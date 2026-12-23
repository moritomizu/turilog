// Run with a Firestore emulator and @firebase/rules-unit-testing v3 (Firebase SDK v10).
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, getDocs, serverTimestamp } from "firebase/firestore";
import { readFileSync } from "node:fs";
const env=await initializeTestEnvironment({projectId:"demo-tsurilogue-catch-research",firestore:{rules:readFileSync("firestore.rules","utf8")}});
try {
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    for(const [uid,plan] of [["owner","tester"],["other","tester"],["normal","free"],["granted","free"],["revoked","free"]])await setDoc(doc(db,"users",uid),{uid,subscriptionPlan:plan});
    await setDoc(doc(db,"catchResearchAccess","granted"),{enabled:true});
    await setDoc(doc(db,"catchResearchAccess","revoked"),{enabled:false});
  });
  const owner=env.authenticatedContext("owner").firestore();
  const other=env.authenticatedContext("other").firestore();
  const normal=env.authenticatedContext("normal").firestore();
  const granted=env.authenticatedContext("granted").firestore();
  const revoked=env.authenticatedContext("revoked").firestore();
  const admin=env.authenticatedContext("admin",{admin:true}).firestore();
  const anon=env.unauthenticatedContext().firestore();
  const id="mcl3_2025-12-12_am", path=["users","owner","catchResearchTrips",id];
  const record={field:"mcl3",date:"2025-12-12",slot:"am",source:"captain",count:0,personMinutes:360,measuredCount:0,largeCount:0,maxSizeCm:null,risingCount:null,risingMinutes:null,fallingCount:null,fallingMinutes:null,version:"catch-research-v1",revision:1,createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
  await assertSucceeds(setDoc(doc(owner,...path),record));
  await assertSucceeds(getDoc(doc(owner,...path)));
  await assertSucceeds(getDocs(collection(owner,"users","owner","catchResearchTrips")));
  for(const db of [other,normal,granted,revoked,admin,anon])await assertFails(getDoc(doc(db,...path)));
  const grantDoc=doc(granted,"catchResearchAccess","granted");
  await assertSucceeds(getDoc(grantDoc));
  await assertSucceeds(getDoc(doc(normal,"catchResearchAccess","normal")));
  await assertFails(getDoc(doc(normal,"catchResearchAccess","granted")));
  await assertFails(getDoc(doc(admin,"catchResearchAccess","granted")));
  await assertFails(getDoc(doc(anon,"catchResearchAccess","granted")));
  await assertFails(getDocs(collection(granted,"catchResearchAccess")));
  await assertFails(setDoc(doc(normal,"catchResearchAccess","normal"),{enabled:true}));
  await assertFails(setDoc(doc(other,"catchResearchAccess","normal"),{enabled:true}));
  await assertFails(setDoc(doc(admin,"catchResearchAccess","normal"),{enabled:true}));
  await assertFails(updateDoc(grantDoc,{enabled:false}));
  await assertFails(deleteDoc(grantDoc));
  const grantedTrip=doc(granted,"users","granted","catchResearchTrips",id);
  await assertSucceeds(setDoc(grantedTrip,record));
  await assertSucceeds(getDoc(grantedTrip));
  await assertSucceeds(getDocs(collection(granted,"users","granted","catchResearchTrips")));
  await assertFails(getDoc(doc(other,"users","granted","catchResearchTrips",id)));
  await assertFails(getDoc(doc(granted,"users","other")));
  await assertFails(updateDoc(doc(granted,"users","granted"),{subscriptionPlan:"tester"}));
  await assertFails(setDoc(doc(revoked,"users","revoked","catchResearchTrips",id),record));
  await env.withSecurityRulesDisabled(async ctx=>{
    await updateDoc(doc(ctx.firestore(),"catchResearchAccess","granted"),{enabled:false});
  });
  await assertFails(getDoc(grantedTrip));
  await assertFails(deleteDoc(grantedTrip));
  await env.withSecurityRulesDisabled(async ctx=>{
    await updateDoc(doc(ctx.firestore(),"catchResearchAccess","granted"),{enabled:true});
  });
  await assertSucceeds(getDoc(grantedTrip));
  await assertSucceeds(deleteDoc(grantedTrip));
  await assertFails(setDoc(doc(normal,"users","normal","catchResearchTrips",id),record));
  await assertFails(setDoc(doc(owner,"users","owner","catchResearchTrips","invalid"),record));
  await assertFails(updateDoc(doc(owner,...path),{count:5,location:"secret",revision:2,updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(doc(owner,...path),{count:-1,revision:2,updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(doc(owner,...path),{count:3,largeCount:4,revision:2,updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(doc(owner,...path),{revision:3,updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(doc(owner,...path),{count:3,measuredCount:null,largeCount:null,revision:2,updatedAt:serverTimestamp()}));
  const reviewPath=["users","owner","catchResearchReviews","review1"];
  const review={version:"catch-research-v1",findingKey:"baseline-needed",findingText:"比較の片方なし",rating:"verify",note:"",evidence:"{}",createdAt:serverTimestamp()};
  await assertSucceeds(setDoc(doc(owner,...reviewPath),review));
  await assertFails(getDoc(doc(other,...reviewPath)));
  await assertFails(getDoc(doc(anon,...reviewPath)));
  await assertFails(updateDoc(doc(owner,...reviewPath),{rating:"new"}));
  await assertFails(setDoc(doc(owner,"users","owner","catchResearchReviews","bad"),{...review,note:"a".repeat(301)}));
  await assertSucceeds(deleteDoc(doc(owner,...reviewPath)));
  await assertSucceeds(deleteDoc(doc(owner,...path)));
  console.log("PASS: pilot owner-only gate, dedicated grant/revoke, no self-grant or admin promotion, tester entitlement, anonymous/other/admin cross-account deny, validation, revisions, immutable reviews, deletion.");
} finally {
  await env.cleanup();
}
