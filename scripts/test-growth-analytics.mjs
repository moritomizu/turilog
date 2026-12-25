// Offline tests against synthetic data. No credentials or production calls.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const nativeRequire = createRequire(import.meta.url);
function load(relative, modules = {}) {
  const filename = new URL(relative, import.meta.url);
  const src = readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const out = { exports: {} };
  new Function("require","module","exports",compiled)(name => Object.hasOwn(modules,name) ? modules[name] : nativeRequire(name),out,out.exports);
  return out.exports;
}
const analytics = load("../src/lib/growthAnalytics.ts");
const now = Date.parse("2026-12-25T10:00:00+09:00");
const row = (id,data) => ({id,data});
const users = [
  row("a",{displayName:"Angler",email:"fake-a@example.test",authCreatedAt:"2026-10-01T00:00:00Z",subscriptionPlan:"free"}),
  row("b",{displayName:"Before Midnight",createdAt:"2026-12-24T00:00:00Z",subscriptionPlan:"free"}),
  row("staff",{subscriptionPlan:"tester",authCreatedAt:"2026-12-01T00:00:00Z"}),
  row("business",{subscriptionPlan:"groupPro",authCreatedAt:"2026-12-01T00:00:00Z"}),
  row("new",{authCreatedAt:"2026-12-24T15:01:00Z",acquisition:{utmSource:"MCL3"}})
];
const catches = [
  row("first",{userId:"a",createdAt:"2026-10-02T00:00:00Z",fishType:"真鯛",sizeCm:40}),
  row("second",{userId:"a",createdAt:"2026-10-03T00:00:00Z"}),
  row("proxy",{userId:"b",postedByUserId:"a",createdAt:"2026-12-24T15:30:00Z",fishType:"メバル",sizeCm:20,isProxyPost:true,latitude:12,longitude:13,comment:"private",imageUrl:"private-url"}),
  row("staffpost",{userId:"staff",createdAt:"2026-12-24T15:30:00Z"}),
  row("bizpost",{userId:"business",createdAt:"2026-12-24T15:30:00Z"}),
  row("undated",{userId:"a",createdAt:"bad"}),
  row("orphan",{userId:"deleted",createdAt:"2026-12-24T15:30:00Z"})
];
const dates = new Map([["a",{registeredAt:"2026-10-01T00:00:00.000Z",lastLoginAt:"2026-12-24T15:00:00.000Z"}]]);
const base={users,catches,dates,internalIds:new Set(["business"]),days:30,now,includeInternal:false};
const {summary,users:filtered}=analytics.buildGrowthSnapshot(base);
assert.equal(summary.profiles,3);
assert.equal(summary.internalProfiles,2);
assert.equal(summary.posts,1);
assert.equal(summary.postingUsers,1);
assert.equal(summary.registrations,1);
assert.equal(summary.unknownRegistrationDates,1); // legacy createdAt never treated as registration
assert.equal(summary.unknownPostDates,1);
assert.equal(summary.orphanPosts,1);
assert.equal(summary.firstPostRate.converted,1);
assert.equal(summary.repeatPostRate.converted,1);
assert.equal(summary.repeatPostRate.eligible,1);
assert.equal(summary.daily.at(-1).date,"2026-12-25");
assert.equal(summary.daily.at(-1).posts,1);
assert.equal(filtered.find(u=>u.uid==="b").totalPosts,0);
assert.equal(filtered.find(u=>u.uid==="b").receivedProxyPosts,1);
assert.equal(filtered.find(u=>u.uid==="a").totalPosts,4);
assert.equal(analytics.filterGrowthUsers(filtered,"fake-a","posting").length,1);
assert.equal(analytics.filterGrowthUsers(filtered,"","never").length,2);
assert.equal(analytics.buildGrowthSnapshot({...base,includeInternal:true}).summary.posts,3);
const p=analytics.postProjection(catches[2]);
for (const field of ["latitude","longitude","comment","imageUrl"]) assert.ok(!(field in p));
assert.equal(p.posterId,"a");
assert.equal(analytics.authDate("0"),null);
assert.equal(analytics.authDate("1735689600000"),"2025-01-01T00:00:00.000Z");

let lookups=0;
let currentProfile={subscriptionPlan:"free",adminGrantedPlans:["groupPro"]};
const admin=load("../src/lib/server/adminAccess.ts",{"./firebaseRest":{
  getBearerToken(request){const value=request.headers.get("authorization");if(!value)throw Object.assign(new Error("missing"),{status:401});return value;},
  async verifyFirebaseIdToken(){return {uid:"a"};},
  async getServiceAccountAccessToken(){return "stub";},
  async getFirestoreDocument(){lookups++;return currentProfile;}
}});
delete process.env.NEXT_PUBLIC_ADMIN_UIDS;
delete process.env.GROWTH_ADMIN_UIDS;
const req=new Request("https://example.test/api/admin/growth",{headers:{authorization:"Bearer test"}});
await assert.rejects(admin.requireGrowthAdmin(new Request(req.url)),{status:401});
assert.equal(lookups,0);
await assert.rejects(admin.requireGrowthAdmin(req),{status:403});
currentProfile={subscriptionPlan:"tester"};
assert.equal((await admin.requireGrowthAdmin(req)).requesterUid,"a");
process.env.GROWTH_ADMIN_UIDS="different";
await assert.rejects(admin.requireGrowthAdmin(req),{status:403});
delete process.env.GROWTH_ADMIN_UIDS;
currentProfile={subscriptionPlan:"free"};
process.env.NEXT_PUBLIC_ADMIN_UIDS="a";
assert.equal((await admin.requireGrowthAdmin(req)).requesterUid,"a");
delete process.env.NEXT_PUBLIC_ADMIN_UIDS;

let authorized=false, reads=0;
const route=load("../src/app/api/admin/growth/route.ts",{
  "next/server":{NextResponse:{json:(body,opts)=>new Response(JSON.stringify(body),opts)}},
  "@/lib/server/adminAccess":{configuredAdminIds:()=>new Set(),requireGrowthAdmin:async request=>{
    if(!request.headers.get("authorization"))throw Object.assign(new Error("missing"),{status:401});
    if(!authorized)throw Object.assign(new Error("denied"),{status:403});
    return {accessToken:"test"};}},
  "@/lib/server/firebaseRest":{getErrorStatus:e=>e.status??500},
  "@/lib/server/growthData":{getGrowthData:async()=>{reads++;return {users,catches,dates,loadedAt:now,authAvailable:true};},getUserFeatureCounts:async()=>({groups:1,tournaments:1,aiReports:0,groupsCreated:0,tournamentsCreated:0})},
  "@/lib/growthAnalytics":analytics
});
const call=async path=>route.GET(new Request("https://example.test/api/admin/growth"+path,{headers:{authorization:"Bearer test"}}));
assert.equal((await route.GET(new Request(req.url))).status,401);
assert.equal((await call("?uid=a")).status,403);
assert.equal(reads,0);
authorized=true;
assert.equal((await call("?uid=../secret")).status,400);
assert.equal(reads,0);
const res=await call("?uid=b");
assert.equal(res.status,200);
assert.match(res.headers.get("Cache-Control"),/no-store/);
const detail=await res.json();
assert.equal(detail.posts[0].relation,"receivedProxy");
assert.equal(detail.posts[0].fishType,"メバル");
for(const field of ["ownerId","posterId","latitude","longitude","comment","imageUrl"]) assert.ok(!(field in detail.posts[0]));
assert.equal((await call("?uid=not-found")).status,404);
const overview=await (await call("?days=90&status=posting")).json();
assert.equal(overview.summary.days,90);
assert.ok(overview.users.every(u=>u.periodPosts>0&&!u.internal));
console.log("PASS: growth KPI / JST windows / attribution / cohort eligibility / privacy projection / authorization / route behavior");
