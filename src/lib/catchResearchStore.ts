"use client";
import { addDoc, collection, doc, getDocs, getDocFromServer, getDocsFromServer, query, where, runTransaction, serverTimestamp, deleteDoc } from "firebase/firestore";
import { getUserProfile } from "@/lib/userProfiles";
import { getFirebaseAuth, getFirebaseDb } from "@/lib/firebase";
import { RESEARCH_VERSION, REVIEW_RATINGS, tripId, validateTrip, normalizeResearchCatch, type ResearchCatchCandidate, type ResearchTrip, type TripInput, type ResearchAnalysis, type ReviewRating } from "@/lib/catchResearch";

import { ownedResearchPhotoUrl, type ResearchPhotoCandidate } from "@/lib/catchResearchPhoto";

export type StoredTrip = ResearchTrip & { revision: number };
export type StoredReview = { id: string; version: string; rating: ReviewRating; findingKey: string; findingText: string; evidence: string; note: string; createdAt: string | null };
function assertSelf(uid: string) {
  if (getFirebaseAuth().currentUser?.uid !== uid) throw new Error("再ログインしてください。");
}
// The same gate is used by the pilot and its links. Production rules remain authoritative.
export async function hasCatchResearchAccess(uid:string):Promise<boolean> {
  assertSelf(uid);
  const user=getFirebaseAuth().currentUser;
  const [profile,token]=await Promise.all([getUserProfile(uid),user?.getIdTokenResult()]);
  assertSelf(uid);
  if(profile?.subscriptionPlan==="tester"||token?.claims.admin===true) return true;
  const grant=await getDocFromServer(doc(getFirebaseDb(),"catchResearchAccess",uid));
  assertSelf(uid);
  return grant.exists()&&grant.data().enabled===true;
}
export async function loadResearchCatchCatalog(uid:string):Promise<{records:ResearchCatchCandidate[];photos:ResearchPhotoCandidate[]}> {
  assertSelf(uid);
  const snapshot=await getDocsFromServer(query(collection(getFirebaseDb(),"catches"),where("userId","==",uid)));
  assertSelf(uid);
  // Read only the fields needed for candidates. No catch document is modified.
  const records:ResearchCatchCandidate[]=[],photos:ResearchPhotoCandidate[]=[];
  for(const d of snapshot.docs){
    const raw=d.data(),candidate=normalizeResearchCatch(d.id,raw,uid);
    if(!candidate) continue;
    records.push(candidate);
    const url=ownedResearchPhotoUrl(raw.imageUrl,uid,process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET);
    if(url) photos.push({...candidate,url});
  }
  return {records,photos};
}
export async function loadResearchCatchCandidates(uid:string):Promise<ResearchCatchCandidate[]> {
  return (await loadResearchCatchCatalog(uid)).records;
}
function tripsRef(uid:string) {
  assertSelf(uid);
  return collection(getFirebaseDb(),"users",uid,"catchResearchTrips");
}
function reviewsRef(uid:string) {
  assertSelf(uid);
  return collection(getFirebaseDb(),"users",uid,"catchResearchReviews");
}
export async function loadResearchTrips(uid:string):Promise<StoredTrip[]> {
  const result=await getDocs(tripsRef(uid));
  return result.docs.map(d=>{
    const x=d.data();
    const t:TripInput={
      field:x.field,date:x.date,slot:x.slot,source:x.source,count:x.count,personMinutes:x.personMinutes,
      measuredCount:x.measuredCount,largeCount:x.largeCount,maxSizeCm:x.maxSizeCm,
      risingCount:x.risingCount,risingMinutes:x.risingMinutes,fallingCount:x.fallingCount,fallingMinutes:x.fallingMinutes
    };
    if(validateTrip(t)||tripId(t)!==d.id||!Number.isSafeInteger(x.revision)||x.revision<1) throw new Error("保存済みデータに不整合があります。分析を停止しました。");
    return {...t,id:d.id,revision:x.revision};
  }).sort((a,b)=>b.date.localeCompare(a.date)||a.field.localeCompare(b.field)||a.slot.localeCompare(b.slot));
}
export async function saveResearchTrip(uid:string,input:TripInput,expectedRevision:number|null) {
  const err=validateTrip(input);
  if(err) throw new Error(err);
  const id=tripId(input),ref=doc(tripsRef(uid),id);
  await runTransaction(getFirebaseDb(),async tx=>{
    const previous=await tx.get(ref);
    if(expectedRevision===null) {
      if(previous.exists()) throw new Error("同じフィールド・日付・便が登録済みです。記録一覧から編集してください。");
      tx.set(ref,{...input,version:RESEARCH_VERSION,revision:1,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
    } else {
      if(!previous.exists()||previous.data().revision!==expectedRevision) throw new Error("記録が変更されています。再読み込みしてから編集してください。");
      tx.update(ref,{...input,revision:expectedRevision+1,updatedAt:serverTimestamp()});
    }
  });
  return id;
}
export async function removeResearchTrip(uid:string,t:StoredTrip) {
  const ref=doc(tripsRef(uid),t.id);
  await runTransaction(getFirebaseDb(),async tx=>{
    const previous=await tx.get(ref);
    if(!previous.exists()||previous.data().revision!==t.revision) throw new Error("記録が変更されています。再読み込みしてください。");
    tx.delete(ref);
  });
}
export async function loadResearchReviews(uid:string):Promise<StoredReview[]> {
  const result=await getDocs(reviewsRef(uid));
  return result.docs.map(d=>{
    const x=d.data();
    return {id:d.id,version:String(x.version??""),rating:x.rating as ReviewRating,
      findingKey:String(x.findingKey??""),findingText:String(x.findingText??""),evidence:String(x.evidence??""),
      note:String(x.note??""),createdAt:x.createdAt?.toDate?.().toISOString?.()??null};
  }).sort((a,b)=>(b.createdAt??"").localeCompare(a.createdAt??""));
}
export async function saveResearchReview(uid:string,analysis:ResearchAnalysis,findingKey:string,rating:ReviewRating,note:string) {
  const finding=analysis.findings.find(f=>f.key===findingKey);
  if(!finding||!REVIEW_RATINGS.includes(rating)||note.length>300) throw new Error("評価する分析結果と評価を選択してください。");
  // IDs consist only of field/date/slot, no precise location, photo or angler identifiers.
  const evidence=JSON.stringify(analysis);
  if(evidence.length>30000) throw new Error("分析対象が多すぎます。対象期間を狭めてください。");
  await addDoc(reviewsRef(uid),{version:RESEARCH_VERSION,findingKey,findingText:finding.text,rating,note,evidence,createdAt:serverTimestamp()});
}
export async function removeResearchReview(uid:string,id:string) {
  await deleteDoc(doc(reviewsRef(uid),id));
}
