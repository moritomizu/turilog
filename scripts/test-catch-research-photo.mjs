import assert from "node:assert/strict";
import {ownedResearchPhotoUrl,photosForTrip,fitPhoto,reportMetricOptions,reportDisplayMetrics,defaultReportMetricIds,reportLayout,REPORT_FORMATS} from "../src/lib/catchResearchPhoto.ts";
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
const metrics=reportMetricOptions(trip);
assert.deepEqual(metrics.map(m=>m.id),["total","max","measured","cpue","effort"]);
assert.equal(metrics[0].value,"8");assert.equal(metrics[0].label,"船中釣果");
assert.equal(metrics[1].label,"この日の最大");assert.equal(metrics[1].value,"61");assert.equal(metrics[1].note,"計測記録内");
assert.equal(metrics.find(m=>m.id==="cpue").value,"4.00");assert.ok(metrics.every(m=>!m.label.includes("50cm")));
assert.deepEqual(defaultReportMetricIds(trip),["total","max"]);
assert.deepEqual(reportDisplayMetrics(trip,"simple",["total","max"]),[]);
assert.deepEqual(reportDisplayMetrics(trip,"catch",["cpue"]).map(m=>m.id),["total","max"]);
assert.deepEqual(reportDisplayMetrics(trip,"data",["cpue","measured"]).map(m=>m.id),["measured","cpue"]);
assert.equal(reportDisplayMetrics(trip,"data",["total","max","measured","cpue","effort"]).length,4);
assert.deepEqual(reportDisplayMetrics(trip,"data",[]).map(m=>m.id),["total"]);
const missing={...trip,source:"personal",count:0,maxSizeCm:null,measuredCount:null,largeCount:null,personMinutes:null};
assert.deepEqual(reportMetricOptions(missing),[{id:"total",label:"本人釣果",value:"0",unit:"匹"}]);
assert.deepEqual(reportDisplayMetrics(missing,"data",["max"]).map(m=>m.id),["total"]);
for(const {height} of Object.values(REPORT_FORMATS)){
  for(const n of [0,1,2,3,4]){
    for(const photo of [true,false]){
      const l=reportLayout(height,n,photo);
      assert.ok(l.statsTop>=l.headerBottom,"metrics below header");
      assert.ok(l.statsTop+Math.ceil(n/2)*l.rowHeight<=l.logoTop,"metrics above logo");
      assert.ok(l.logoTop+94<height,"logo inside canvas");
      if(photo)assert.ok(l.photoBottom>l.headerBottom+8,"contained photo region positive");
    }
  }
}
console.log("PASS: owned photo URL, trip scope, contain/cover, metric selection, measured maximum, missing values, 3-format layout bounds");
