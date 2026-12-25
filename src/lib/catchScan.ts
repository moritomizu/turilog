/** MCL3 pilot: one row per visible fish; never infer a missing tag or unpictured fish. */
export const SCAN_MODEL = "gpt-5.4-mini-2026-03-17";
export const SCAN_MAX_FISH = 120;
export const SCAN_DAILY_LIMIT = 10;
export const SCAN_MAX_IMAGE_BYTES = 2_500_000;
export const TAGS = ["赤","青","黄","緑","白","黒","橙","紫","ピンク","その他","タグなし","不明"] as const;
export type Tag = typeof TAGS[number];
export type ScanFish = { species:string; tag:Tag; review:boolean };
export type ScanUsage = {input:number;cached:number;output:number;usd:number;model:string};
export type ScanConfirmation = {fish:ScanFish[]; anglers:number|null; fullCatch:boolean; uniqueTags:boolean; basis:"madai"|"all"; scanId:string|null};
export type SavedScan = ScanConfirmation & {savedAt:string; usage:ScanUsage|null};
export type ReportScan = { species:{name:string;count:number}[]; total:number; anglers:number|null; fullCatch:boolean; leader:{count:number;tags:Tag[];basis:string}|null };
export function isScanPilot(email:string|undefined|null, verified:boolean, allowedEmail:string|undefined) {
  return verified && !!allowedEmail?.trim() && email?.trim().toLowerCase()===allowedEmail.trim().toLowerCase();
}
export function normalizeFish(value:unknown):ScanFish[]|null {
  if(!Array.isArray(value)||value.length>SCAN_MAX_FISH)return null;
  const result:ScanFish[]=[];
  for(const input of value){
    if(!input||typeof input!=="object")return null;
    const {species,tag,review}=input;
    if(typeof species!=="string"||!species.trim()||species.trim().length>24||/[\x00-\x1f\x7f<>]/.test(species)||!TAGS.includes(tag)||typeof review!=="boolean")return null;
    const name=species.trim().normalize("NFKC");
    if(name.length>24)return null;
    result.push({species:name,tag,review});
  }
  return result;
}
export function parseConfirmation(value:unknown):ScanConfirmation|null {
  if(!value||typeof value!=="object")return null;
  const x=value as Record<string,unknown>, fish=normalizeFish(x.fish);
  if(!fish||fish.some(f=>f.review)||!(x.anglers===null||typeof x.anglers==="number"&&Number.isInteger(x.anglers)&&x.anglers>=1&&x.anglers<=1000)
    ||typeof x.fullCatch!=="boolean"||typeof x.uniqueTags!=="boolean"||!(x.basis==="madai"||x.basis==="all")
    ||!(x.scanId===null||typeof x.scanId==="string"&&/^\d{4}-\d{2}-\d{2}_[0-9]$/.test(x.scanId)))return null;
  if(x.fullCatch&&fish.length===0)return null;
  return {fish,anglers:x.anglers as number|null,fullCatch:x.fullCatch,uniqueTags:x.uniqueTags,basis:x.basis,scanId:x.scanId as string|null};
}
export function scanSummary(s:ScanConfirmation):ReportScan {
  const species=new Map<string,number>();
  for(const f of s.fish)species.set(f.species,(species.get(f.species)??0)+1);
  const target=s.basis==="madai"?s.fish.filter(f=>f.species==="マダイ"||f.species==="真鯛"):s.fish;
  const tagCounts=new Map<Tag,number>();
  for(const f of target)tagCounts.set(f.tag,(tagCounts.get(f.tag)??0)+1);
  const known=(f:ScanFish)=>!["その他","タグなし","不明"].includes(f.tag);
  const allTags=new Set(s.fish.map(f=>f.tag));
  const best=Math.max(0,...tagCounts.values());
  // Unknown species may be target fish; unknown/missing tags or shared tags cannot produce a top angler.
  const canRank=s.fullCatch&&s.uniqueTags&&s.anglers!==null&&s.anglers>=allTags.size&&s.fish.every(f=>!f.review&&f.species!=="不明"&&known(f))&&best>0;
  const leader=canRank?{count:best,tags:[...tagCounts].filter(([,n])=>n===best).map(([tag])=>tag),basis:s.basis==="madai"?"マダイ":"全魚種"}:null;
  return {species:[...species].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,"ja")),total:s.fish.length,anglers:s.anglers,fullCatch:s.fullCatch,leader};
}
export function estimateScanUsage(input:number,cached:number,output:number):ScanUsage {
  if(![input,cached,output].every(v=>Number.isSafeInteger(v)&&v>=0)||cached>input)throw new Error("使用量を確認できません。");
  return {input,cached,output,usd:((input-cached)*0.75+cached*0.075+output*4.5)/1_000_000,model:SCAN_MODEL};
}
export function scanReportText(report:ReportScan){
  const items=report.species.map(s=>s.name+" "+s.count+"匹").join(" / ");
  const lines=items?[report.fullCatch?"船中釣果内訳："+items:"写真内の釣果："+items]:[];
  if(report.fullCatch&&report.anglers!==null)lines.push("実釣人数："+report.anglers+"名");
  if(report.leader)lines.push("竿頭（"+report.leader.basis+"）："+report.leader.count+"匹"+(report.leader.tags.length>1?"（同率"+report.leader.tags.length+"名）":""));
  return lines.join("\n");
}
