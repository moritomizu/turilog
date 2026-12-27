import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const script = readFileSync(new URL("../public/firebase-messaging-sw.js", import.meta.url), "utf8");
const handlers = new Map();
let calls = [], records = [], messages = [], windows = [], fail = 0;
const self = {
  location: { origin: "https://preview.example.test" },
  addEventListener(name, handler) { handlers.set(name, handler); },
  skipWaiting() { return Promise.resolve(); },
  registration: { async showNotification(title, options) { calls.push({title, options}); if (fail > 0) { fail--; throw Error("synthetic display failure"); } } },
  clients: { claim(){return Promise.resolve();}, async matchAll(){return [{postMessage(message){messages.push(message);}}];}, async openWindow(url){windows.push(url);} }
};
vm.runInNewContext(script,{self, URL, Response, Date, caches:{async open(){return {async put(url,res){records.push({url,data:await res.json()});}};}}});
async function event(name, payload={}) {
  let work;
  handlers.get(name)({...payload,waitUntil(promise){work=promise;}});
  await work;
}
await event("install");
await event("activate");
await event("push",{data:{json:()=>({notification:{title:"Title",body:"Body"},data:{category:"growthMarketing",url:"/ja/notifications?item=abc&from=push"}})}});
assert.equal(calls.at(-1).title,"Title");
assert.equal(calls.at(-1).options.data.url,"/ja/notifications?item=abc&from=push");
assert.equal(records.at(-1).data.status,"shown");
assert.deepEqual(Object.keys(records.at(-1).data).sort(),["at","status"]);
assert.equal(messages.at(-1).type,"TSURILOGUE_GROWTH_PUSH_DIAGNOSTIC");
await event("push",{data:{json:()=>({data:{category:"growthMarketing",title:"Data title",body:"Data body",url:"//external.test"}})}});
assert.equal(calls.at(-1).title,"Data title");
assert.equal(calls.at(-1).options.body,"Data body");
assert.equal(calls.at(-1).options.data.url,"/");
fail=1;
await event("push",{data:{json:()=>({data:{category:"growthMarketing",title:"Fallback"}})}});
assert.equal(records.at(-1).data.status,"shown");
assert.equal(calls.at(-1).options.icon,undefined);
fail=2;
await event("push",{data:{json:()=>({data:{category:"growthMarketing",title:"Fail twice"}})}});
assert.equal(records.at(-1).data.status,"displayFailed");
const before=records.length;
await event("push",{data:{json:()=>({notification:{title:"Legacy",body:"Existing notification"},data:{category:"systemNotice",url:"/ja"}})}});
assert.equal(records.length,before);
assert.equal(calls.at(-1).title,"Legacy");
await event("notificationclick",{notification:{data:{url:"/ja/notifications?item=abc&from=push"},close(){}}});
assert.equal(windows.at(-1),"https://preview.example.test/ja/notifications?item=abc&from=push");
await event("notificationclick",{notification:{data:{url:"//external.test"},close(){}}});
assert.equal(windows.at(-1),"https://preview.example.test/");
console.log("PASS: service worker notification/data payload, minimal fallback, local-only diagnostics, legacy notices and click URL safety");
