import type { ResearchCatchCandidate, TripInput } from "./catchResearch";
import type { ReportScan } from "./catchScan";

export type ResearchPhotoCandidate = ResearchCatchCandidate & { url: string };
export const MAX_REPORT_PHOTO_BYTES = 20 * 1024 * 1024;
export const REPORT_IMAGE_TYPES = ["image/jpeg","image/png","image/webp","image/gif","image/avif","image/heic","image/heif"];
export function ownedResearchPhotoUrl(value: unknown, uid: string, bucket: string | undefined): string | null {
  if (typeof value !== "string" || !bucket || !uid || uid.includes("/") || !/^[a-z0-9._-]+$/i.test(bucket)) return null;
  try {
    const url = new URL(value);
    if (url.origin !== "https://firebasestorage.googleapis.com" || url.username || url.password || url.hash) return null;
    const prefix = "/v0/b/" + bucket + "/o/";
    if (!url.pathname.startsWith(prefix)) return null;
    const path = decodeURIComponent(url.pathname.slice(prefix.length));
    const parts = path.split("/");
    if (parts.length !== 3 || parts[0] !== "catches" || parts[1] !== uid || !parts[2] || parts[2] === ".." || parts[2] === "." || /[\x00-\x1f\x7f\\]/.test(path)) return null;
    const token = url.searchParams.get("token");
    if (!token || !/^[a-z0-9-]{8,128}$/i.test(token) || url.searchParams.get("alt") !== "media") return null;
    return "https://firebasestorage.googleapis.com" + prefix + encodeURIComponent(path) + "?alt=media&token=" + token;
  } catch { return null; }
}
export function photosForTrip(photos: ResearchPhotoCandidate[], trip: TripInput) {
  return photos.filter(p => p.date === trip.date && p.field === trip.field && (trip.source === "captain" || p.personal))
    .sort((a,b) => (b.sizeCm ?? -1) - (a.sizeCm ?? -1) || a.caughtAt.localeCompare(b.caughtAt));
}
export const REPORT_FORMATS = { feed: {width:1080,height:1350}, square:{width:1080,height:1080}, story:{width:1080,height:1920} } as const;
export type ReportFormat = keyof typeof REPORT_FORMATS;
export type ReportTemplate = "simple" | "catch" | "data";
export type ReportFit = "contain" | "cover";
export function fitPhoto(sw:number, sh:number, w:number, h:number, fit:ReportFit) {
  const scale = fit === "contain" ? Math.min(w/sw,h/sh) : Math.max(w/sw,h/sh);
  return { x:(w-sw*scale)/2, y:(h-sh*scale)/2, width:sw*scale, height:sh*scale };
}
export const REPORT_METRIC_IDS = ["total","max","measured","perAngler","anglers"] as const;
export type ReportMetricId = (typeof REPORT_METRIC_IDS)[number] | `species:${string}` | "leader";
export type ReportTrip = TripInput & { scanReport?: ReportScan };
export type ReportMetric = { id:ReportMetricId; label:string; value:string; unit:string; note?:string };
export const MAX_REPORT_METRICS = 4;
export const MAX_REPORT_ANGLERS = 1000;
export function reportAnglerCount(raw:string):number|null {
  if(!/^\d+$/.test(raw.trim()))return null;
  const n=Number(raw);
  return Number.isSafeInteger(n)&&n>=1&&n<=MAX_REPORT_ANGLERS?n:null;
}
export function reportMetricOptions(t:ReportTrip, anglerCount:number|null=null):ReportMetric[] {
  const scan=t.source==="captain"?t.scanReport:undefined;
  const total=scan?.fullCatch?scan.total:t.count;
  const result:ReportMetric[] = [{id:"total",label:scan?.fullCatch?"船中総釣果":t.source==="captain"?"船中釣果":"本人釣果",value:String(total),unit:"匹"}];
  if(t.maxSizeCm!==null)result.push({id:"max",label:"この日の最大",value:String(t.maxSizeCm),unit:"cm",note:"計測記録内"});
  if(t.measuredCount!==null)result.push({id:"measured",label:"計測した魚",value:String(t.measuredCount),unit:"匹"});
  // Actual fishing participants only; aggregate effort minutes cannot reveal a headcount.
  // Personal reports have no crew-level average.
  if(t.source==="captain"&&anglerCount!==null&&Number.isSafeInteger(anglerCount)&&anglerCount>=1&&anglerCount<=MAX_REPORT_ANGLERS){
    const average=total/anglerCount;
    const value=average>0&&average<0.01?"<0.01":String(Number(average.toFixed(2)));
    result.push({id:"perAngler",label:"1人あたり",value,unit:"匹",note:anglerCount+"名の平均"});
    result.push({id:"anglers",label:"釣り人数",value:String(anglerCount),unit:"名"});
  }
  if(scan){
    for(const item of scan.species)result.push({id:("species:"+item.name) as ReportMetricId,label:item.name,value:String(item.count),unit:"匹",...(scan.fullCatch?{}:{note:"写真内"})});
    if(scan.leader)result.push({id:"leader",label:"竿頭（"+scan.leader.basis+"）",value:String(scan.leader.count),unit:"匹",note:scan.leader.tags.length>1?"同率"+scan.leader.tags.length+"名":scan.leader.tags[0]+"タグ"});
  }
  return result;
}
export function defaultReportMetricIds(t:ReportTrip):ReportMetricId[] {
  return reportMetricOptions(t).filter(m=>m.id==="total"||m.id==="max").map(m=>m.id);
}
export function reportDisplayMetrics(t:ReportTrip, template:ReportTemplate, selected:readonly ReportMetricId[], anglerCount:number|null=null):ReportMetric[] {
  const metrics=reportMetricOptions(t,anglerCount);
  if(template==="simple")return [];
  if(template==="catch")return metrics.filter(m=>m.id==="total"||m.id==="max");
  const chosen=metrics.filter(m=>selected.includes(m.id)).slice(0,MAX_REPORT_METRICS);
  return chosen.length?chosen:metrics.slice(0,1);
}
/** Layout shared by all output formats; all measurements use 1080px canvas width. */
export function reportLayout(height:number,metricCount:number,hasPhoto:boolean){
  const story=height>1600;
  const top=story?108:52, headerBottom=top+185;
  const bottom=story?125:46, logoTop=height-bottom-94;
  const rowCount=Math.ceil(metricCount/2);
  const rowHeight=hasPhoto?(metricCount===1?190:174):(story?250:210);
  const gap=hasPhoto?24:40;
  const metricHeight=rowCount*rowHeight;
  const statsTop=hasPhoto?logoTop-gap-metricHeight:headerBottom+(logoTop-gap-headerBottom-metricHeight)/2;
  return {top,headerBottom,logoTop,statsTop,rowHeight,photoBottom:metricCount?statsTop-22:logoTop-22};
}

