import type { ResearchCatchCandidate, TripInput } from "./catchResearch";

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
export function reportMetrics(t:TripInput, largeCm:number) {
  return {
    total: String(t.count), totalLabel: t.source === "captain" ? "船中釣果" : "本人釣果",
    max: t.maxSizeCm === null ? null : String(t.maxSizeCm),
    large: t.measuredCount && t.largeCount !== null ? {label:largeCm+"cm以上（計測"+t.measuredCount+"匹）", value:String(t.largeCount), unit:"匹"} : null,
    cpue: t.personMinutes ? {label:"1人1時間あたり",value:(t.count/(t.personMinutes/60)).toFixed(2),unit:"匹"} : null
  };
}
