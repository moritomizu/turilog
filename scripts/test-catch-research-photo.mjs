import assert from "node:assert/strict";
import {ownedResearchPhotoUrl,photosForTrip,fitPhoto,reportAnglerCount,reportMetricOptions,reportDisplayMetrics,defaultReportMetricIds,reportLayout,REPORT_FORMATS} from "../src/lib/catchResearchPhoto.ts";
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
// Headcount is supplied explicitly; effort data is never used as a denominator for participant average.
assert.deepEqual(reportMetricOptions(trip).map(m=>m.id),["total","max","measured"]);
const metrics=reportMetricOptions(trip,4);
assert.deepEqual(metrics.map(m=>m.id),["total","max","measured","perAngler","anglers"]);
assert.equal(metrics[0].value,"8");assert.equal(metrics[0].label,"船中釣果");
assert.equal(metrics[1].label,"この日の最大");assert.equal(metrics[1].value,"61");assert.equal(metrics[1].note,"計測記録内");
assert.deepEqual(metrics.find(m=>m.id==="perAngler"),{id:"perAngler",label:"1人あたり",value:"2",unit:"匹",note:"4名の平均"});
assert.equal(metrics.find(m=>m.id==="anglers").value,"4");
assert.equal(reportMetricOptions(trip,3).find(m=>m.id==="perAngler").value,"2.67");
assert.equal(reportMetricOptions({...trip,personMinutes:null},3).find(m=>m.id==="perAngler").value,"2.67");
assert.equal(reportMetricOptions({...trip,count:0,maxSizeCm:null,measuredCount:0,largeCount:0},3).find(m=>m.id==="perAngler").value,"0");
assert.equal(reportMetricOptions({...trip,count:1},1000).find(m=>m.id==="perAngler").value,"<0.01");
assert.ok(metrics.every(m=>!["50cm","1人1時間あたり","合計実釣人時"].some(s=>m.label.includes(s))));
for(const bad of ["","0","-1","1.5","1e2","1001","Infinity","abc"])assert.equal(reportAnglerCount(bad),null);
assert.equal(reportAnglerCount("6"),6);assert.equal(reportAnglerCount(" 6 "),6);
for(const bad of [null,0,-1,2.5,1001,Infinity,NaN])assert.ok(!reportMetricOptions(trip,bad).some(m=>m.id==="perAngler"||m.id==="anglers"));
assert.ok(!reportMetricOptions({...trip,source:"personal"},4).some(m=>m.id==="perAngler"||m.id==="anglers"));
assert.deepEqual(defaultReportMetricIds(trip),["total","max"]);
assert.deepEqual(reportDisplayMetrics(trip,"simple",["total","max"],4),[]);
assert.deepEqual(reportDisplayMetrics(trip,"catch",["perAngler"],4).map(m=>m.id),["total","max"]);
assert.deepEqual(reportDisplayMetrics(trip,"data",["perAngler","measured"],4).map(m=>m.id),["measured","perAngler"]);
assert.equal(reportDisplayMetrics(trip,"data",["total","max","measured","perAngler","anglers"],4).length,4);
assert.deepEqual(reportDisplayMetrics(trip,"data",["perAngler","anglers"]).map(m=>m.id),["total"]);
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
console.log("PASS: owned photo URL, trip scope, contain/cover, metric selection, actual participant average, invalid/unknown headcount, measured maximum, missing values, 3-format layout bounds");
