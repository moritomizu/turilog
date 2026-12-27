import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
const nativeRequire = createRequire(import.meta.url);
function load(path, modules = {}) {
  const compiled = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const out = { exports: {} };
  new Function("require", "module", "exports", compiled)(name => Object.hasOwn(modules, name) ? modules[name] : nativeRequire(name), out, out.exports);
  return out.exports;
}
const analytics = load("../src/lib/growthAnalytics.ts");
const rules = load("../src/lib/growthCampaigns.ts", {"./growthAnalytics": analytics});
const now = Date.now();
const old = new Date(now - 100 * analytics.DAY).toISOString();
const recent = new Date(now - 3 * analytics.DAY).toISOString();
const user = (uid, overrides = {}) => ({uid, internal:false, registeredAt:recent,totalPosts:0,lastPostAt:null,...overrides});
assert.equal(rules.eligibleSegment(user("a"),"newNever",now),true);
assert.equal(rules.eligibleSegment(user("a",{registeredAt:old}),"olderNever",now),true);
assert.equal(rules.eligibleSegment(user("a",{registeredAt:null}),"olderNever",now),false);
assert.equal(rules.eligibleSegment(user("a",{registeredAt:null}),"never",now),true);
assert.equal(rules.eligibleSegment(user("a",{internal:true}),"all",now),false);
assert.equal(rules.eligibleSegment(user("a",{totalPosts:1,lastPostAt:old}),"inactive",now),true);
assert.equal(rules.eligibleSegment(user("a",{totalPosts:1,lastPostAt:null}),"inactive",now),false);
const testDraft = {segment:"never", title:"テスト", body:"テスト本文", destination:"/post", push:false, test:true};
assert.deepEqual(rules.normalizeDraft(testDraft),testDraft);
for (const destination of ["//evil.example", "/\\evil.example", "https://example.test", "/admin", "/post?next=https://example.test"]) assert.throws(()=>rules.normalizeDraft({...testDraft,destination}));
assert.throws(()=>rules.normalizeDraft({...testDraft,title:"x".repeat(81)}));
assert.throws(()=>rules.normalizeDraft({...testDraft,test:"false"}));
assert.deepEqual(rules.prefsFrom(null),{inbox:false,push:false,token:null});
assert.equal(rules.prefsFrom({inbox:false,push:true,token:"x"}).push,false);
const start = new Date(now - 10 * analytics.DAY).toISOString();
assert.equal(rules.progressMetric([{uid:"a",createdAt:start},{uid:"b",createdAt:start}], [{posterId:"a",createdAt:new Date(Date.parse(start)+1).toISOString()},{posterId:"b",createdAt:old},{posterId:"b",createdAt:new Date(now).toISOString()}],now),1);

const db = new Map();
const row = (id,data) => ({id,data});
const profiles = [row("admin",{subscriptionPlan:"tester",notificationEnabled:true,fcmTokens:["legacy"]}),row("a",{notificationEnabled:true,fcmTokens:["legacy"]}),row("b",{notificationEnabled:false}),row("staff",{subscriptionPlan:"tester",notificationEnabled:true})].map(r=>({...r,data:{...r.data,authCreatedAt:recent}}));
for (const p of profiles) db.set("users/"+p.id,p.data);
const rest = {
  getFirestoreDocument:async p=>db.get(p)??null,
  patchFirestoreDocument:async(p,v)=>{db.set(p,{...db.get(p),...v});},
  createFirestoreDocumentOnce:async(p,v)=>{if(db.has(p))return false;db.set(p,{...v});return true;},
  getServiceAccountAccessToken:async()=>"fake",
  runFirestoreQuery:async q=>{
    const prefix=q.from[0].collectionId+"/";
    let list=[...db.entries()].filter(([p])=>p.startsWith(prefix)).map(([p,data])=>row(p.slice(prefix.length),data));
    const f=q.where?.fieldFilter;
    if(f)list=list.filter(r=>f.op==="EQUAL"?r.data[f.field.fieldPath]===f.value.stringValue:Date.parse(r.data[f.field.fieldPath])>=Date.parse(f.value.timestampValue));
    if(q.orderBy)list.sort((a,b)=>Date.parse(b.data.createdAt)-Date.parse(a.data.createdAt));
    return list.slice(0,q.limit);
  }
};
const admin = {configuredAdminIds:()=>new Set(["admin"])};
const growth = {getGrowthData:async()=>({users:profiles,catches:[],dates:new Map(),authAvailable:true,loadedAt:now})};
process.env.FIREBASE_PRIVATE_KEY="synthetic-test-key";
process.env.VERCEL_ENV="preview";
process.env.GROWTH_CAMPAIGNS_ENABLED="true";
process.env.GROWTH_CAMPAIGN_ADMIN_UIDS="admin";
const server = load("../src/lib/server/growthCampaignData.ts",{"../growthAnalytics":analytics,"../growthCampaigns":rules,"./firebaseRest":rest,"./adminAccess":admin,"./growthData":growth});
assert.equal(server.canSendLive("admin"),false);
assert.equal(server.collections().deliveries,"growthDeliveriesPreview");
const c = server.collections();
await server.updatePrefs("a",{action:"inboxPreference",enabled:true},"fake");
assert.equal((await server.userInbox("a","fake")).inbox,true);
const liveDraft={...testDraft,test:false};
const before=await server.previewCampaign("fake","admin",liveDraft);
assert.equal(before.inbox,1);
assert.equal(before.canSend,false);
await assert.rejects(()=>server.sendCampaign("fake","admin",liveDraft,before.challenge), e=>e.status===403);
let preview=await server.previewCampaign("fake","admin",testDraft);
assert.equal(preview.inbox,1);
await assert.rejects(()=>server.sendCampaign("fake","admin",{...testDraft,title:"changed"},preview.challenge),e=>e.status===409);
await assert.rejects(()=>server.sendCampaign("fake","b",testDraft,preview.challenge),e=>e.status===409);
await assert.rejects(()=>server.sendCampaign("fake","admin",testDraft,preview.challenge+"x"),e=>e.status===400);
let sent=await server.sendCampaign("fake","admin",testDraft,preview.challenge);
assert.equal(sent.inbox,1);
await assert.rejects(()=>server.sendCampaign("fake","admin",testDraft,preview.challenge),e=>e.status===409);
assert.equal((await server.userInbox("a","fake")).unread,0);
let inbox=await server.userInbox("admin","fake");
assert.equal(inbox.unread,1);
assert.equal(inbox.items[0].test,true);
const id=inbox.items[0].id;
await assert.rejects(()=>server.markItem("b",id,"read","fake"),e=>e.status===404);
await server.markItem("admin",id,"click","fake");
assert.equal((await server.userInbox("admin","fake")).unread,0);
assert.ok((await server.userInbox("admin","fake")).items[0].clickedAt);
const history=await server.campaignOverview("fake","admin");
assert.equal(history.history[0].read,1);
assert.equal(history.history[0].clicked,1);
assert.equal(history.history[0].posted,null);
assert.equal((await server.campaignOverview("fake","staff")).history.length,0);
assert.equal([...db.keys()].some(k=>k.startsWith("growthDeliveries/")),false);
// Plan changes between preview and send invalidate exact selection. Business send
// here is entirely synthetic: no external network calls or real users.
process.env.VERCEL_ENV="production";
assert.equal(server.canSendLive("admin"),true);
assert.equal(server.canSendLive("staff"),false);
await server.updatePrefs("a",{action:"inboxPreference",enabled:true},"fake");
preview=await server.previewCampaign("fake","admin",liveDraft);
assert.equal(preview.inbox,1);
await server.updatePrefs("a",{action:"inboxPreference",enabled:false},"fake");
await assert.rejects(()=>server.sendCampaign("fake","admin",liveDraft,preview.challenge),e=>e.status===409);
await server.updatePrefs("a",{action:"inboxPreference",enabled:true},"fake");
preview=await server.previewCampaign("fake","admin",liveDraft);
sent=await server.sendCampaign("fake","admin",liveDraft,preview.challenge);
assert.equal(sent.inbox,1);
assert.equal((await server.userInbox("a","fake")).unread,1);
assert.equal((await server.previewCampaign("fake","admin",liveDraft)).cooling,1);
assert.equal((await server.userInbox("admin","fake")).unread,0);
await server.updatePrefs("b",{action:"inboxPreference",enabled:true},"fake");
preview=await server.previewCampaign("fake","admin",liveDraft);
await assert.rejects(()=>server.sendCampaign("fake","admin",liveDraft,preview.challenge),e=>e.status===409);
const token="synthetic_token_1234567890";
const subscriptionHash = "a".repeat(64);
await server.updatePrefs("a",{action:"registerPush",token,deviceKind:"iosPwa",subscriptionHash},"fake");
let aInbox = await server.userInbox("a","fake");
assert.equal(aInbox.push,true);
assert.equal(aInbox.registeredDevice.kind,"iosPwa");
assert.equal(aInbox.registeredDevice.subscriptionHash,subscriptionHash);
assert.ok(aInbox.registeredDevice.registeredAt);
assert.equal(JSON.stringify(aInbox).includes(token),false);
assert.equal((await server.userInbox("a","fake",true)).registeredDevice,null);
await assert.rejects(()=>server.updatePrefs("b",{action:"registerPush",token},"fake"),e=>e.status===400);
await server.updatePrefs("a",{action:"disablePush"},"fake");
assert.equal((await server.userInbox("a","fake")).push,false);
assert.equal((await server.userInbox("a","fake")).registeredDevice,null);
// One-tap setup requires explicit marketing consent, metadata, and production global Push permission.
assert.equal((await server.userPushSetup("staff","fake")).inbox,false);
const staffToken="synthetic_staff_token_1234567890";
await assert.rejects(()=>server.updatePrefs("staff",{action:"registerPush",token:staffToken,deviceKind:"iosPwa",subscriptionHash},"fake"),e=>e.status===400);
await assert.rejects(()=>server.updatePrefs("staff",{action:"registerPush",token:staffToken,consentInbox:true,deviceKind:"iosPwa",subscriptionHash:"invalid"},"fake"),e=>e.status===400);
await server.updatePrefs("staff",{action:"registerPush",token:staffToken,consentInbox:true,deviceKind:"iosPwa",subscriptionHash},"fake");
const staffSetup=await server.userPushSetup("staff","fake");
assert.equal(staffSetup.inbox,true);
assert.equal(staffSetup.push,true);
assert.equal(staffSetup.registeredDevice.kind,"iosPwa");
assert.equal(JSON.stringify(staffSetup).includes(staffToken),false);
assert.ok(db.get(server.collections().prefs+"/staff").inboxConsentAt);
await assert.rejects(()=>server.updatePrefs("b",{action:"registerPush",token:staffToken,consentInbox:true,deviceKind:"iosPwa",subscriptionHash},"fake"),e=>e.status===400);
// Preview Push is synthetic; validate exact device label and payload without sending any network traffic.
process.env.VERCEL_ENV="preview";
process.env.FIREBASE_PROJECT_ID="test-project";
await server.updatePrefs("admin",{action:"registerPush",token,deviceKind:"iosPwa",subscriptionHash,consentInbox:true},"fake");
const pushDraft={...testDraft,push:true};
const pushPreview=await server.previewCampaign("fake","admin",pushDraft);
assert.equal(pushPreview.push,1);
assert.equal(pushPreview.testDevice.kind,"iosPwa");
assert.ok(pushPreview.testDevice.registeredAt);
assert.equal(JSON.stringify(pushPreview).includes(subscriptionHash),false);
const originalFetch = globalThis.fetch;
let requestPayload;
globalThis.fetch=async(url,options)=>{requestPayload=JSON.parse(options.body);return {ok:true};};
try {
  const pushResult=await server.sendCampaign("fake","admin",pushDraft,pushPreview.challenge);
  assert.equal(pushResult.pushAccepted,1);
  assert.equal(requestPayload.message.token,token);
  assert.equal(requestPayload.message.data.category,"growthMarketing");
  assert.equal(requestPayload.message.data.title,"【テスト】テスト");
  assert.equal(requestPayload.message.data.body,"テスト本文");
  assert.equal(requestPayload.message.webpush.headers.TTL,"300");
  assert.equal(requestPayload.message.webpush.headers.Urgency,"high");
} finally {globalThis.fetch=originalFetch;}
// Source invariants: neither private collection is opened in Firestore rules.
assert.ok(readFileSync(new URL("../firestore.rules",import.meta.url),"utf8").includes("allow read, write: if false;"));
console.log("Growth campaign tests passed: segments, consent, safe destinations, signed confirmation, preview isolation, permissions, ownership, clicks, post window, cooldown, duplicate guard, push opt-in.");
