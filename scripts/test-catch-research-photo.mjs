import assert from "node:assert/strict";
import {ownedResearchPhotoUrl,photosForTrip,fitPhoto,reportMetrics,REPORT_FORMATS} from "../src/lib/catchResearchPhoto.ts";
const bucket="test.appspot.com",uid="u1",base="https://firebasestorage.googleapis.com/v0/b/"+bucket+"/o/";
const url=(p)=>base+encodeURIComponent(p)+"?alt=media&token=12345678-abcd";
assert.equal(ownedResearchPhotoUrl(url("catches/u1/写真.jpg"),uid,bucket),url("catches/u1/写真.jpg"));
for(const invalid of [url("catches/u2/p.jpg"),url("catches/u1/../p.jpg"),url("catches/u1/.."),url("catches/u1/p.jpg").replace(bucket,"other.appspot.com"),url("catches/u1/p.jpg").replace("firebasestorage.googleapis.com","evil.example"),url("catches/u1/p.jpg").replace("https:","http:"),url("catches/u1/p.jpg").replace("alt=media","alt=json"),"data:image/svg+xml,test"]){assert.equal(ownedResearchPhotoUrl(invalid,uid,bucket),null);}
const trip={date:"2026-12-13",field:"mcl3",source:"captain",count:8,maxSizeCm:61,measuredCount:5,largeCount:3,personMinutes:120};
const p={id:"a",date:trip.date,field:trip.field,caughtAt:"2026-12-13T00:00:00Z",personal:true,sizeCm:51,url:url("catches/u1/p.jpg")};
assert.deepEqual(photosForTrip([p,{...p,id:"b",sizeCm:61,personal:false},{...p,id:"c",date:"2026-12-12"},{...p,id:"d",field:"tapiyota"}],trip).map(x=>x.id),["b","a"]);
assert.deepEqual(photosForTrip([p,{...p,id:"b",personal:false}],{...trip,source:"personal"}).map(x=>x.id),["a"]);
assert.deepEqual(fitPhoto(2000,1000,1000,1000,"contain"),{x:0,y:250,width:1000,height:500});
assert.deepEqual(fitPhoto(2000,1000,1000,1000,"cover"),{x:-500,y:0,width:2000,height:1000});
assert.equal(REPORT_FORMATS.feed.height,1350);assert.equal(REPORT_FORMATS.story.height,1920);
const m=reportMetrics(trip,50);assert.equal(m.total,"8");assert.equal(m.max,"61");assert.equal(m.large.label,"50cm以上（計測5匹）");assert.equal(m.cpue.value,"4.00");
const missing=reportMetrics({...trip,source:"personal",count:0,maxSizeCm:null,measuredCount:null,largeCount:null,personMinutes:null},50);
assert.equal(missing.total,"0");assert.equal(missing.totalLabel,"本人釣果");assert.equal(missing.max,null);assert.equal(missing.large,null);assert.equal(missing.cpue,null);
console.log("PASS: owned photo URL, trip scoping, personal exclusion, contain/cover, formats, factual metrics and missing values");
