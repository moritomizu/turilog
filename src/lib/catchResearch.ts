/** Pilot-only, deterministic descriptive analysis. No inferred catch or effort values. */
export const RESEARCH_VERSION = "catch-research-v1";
export const RESEARCH_FIELDS = {
  mcl3: { label: "MCL3", fish: "マダイ", method: "タイラバ", largeCm: 50 },
  tapiyota: { label: "TaPiYoTa", fish: "クロダイ", method: "チニング", largeCm: 45 }
} as const;
export type ResearchField = keyof typeof RESEARCH_FIELDS;
export const RESEARCH_SLOTS = ["am", "pm", "full", "other"] as const;
export type ResearchSlot = (typeof RESEARCH_SLOTS)[number];
export const SLOT_LABELS: Record<ResearchSlot, string> = { am: "午前便", pm: "午後便", full: "1日便", other: "その他" };
export type TripInput = {
  field: ResearchField;
  date: string; // Japan local date, not a catch timestamp
  slot: ResearchSlot;
  count: number;
  personMinutes: number | null;
  measuredCount: number | null;
  largeCount: number | null;
  maxSizeCm: number | null;
  risingCount: number | null;
  risingMinutes: number | null;
  fallingCount: number | null;
  fallingMinutes: number | null;
  source: "captain" | "personal";
};
export type ResearchTrip = TripInput & { id: string; revision?: number };
export const REVIEW_RATINGS = ["known", "new", "verify", "incorrect"] as const;
export type ReviewRating = (typeof REVIEW_RATINGS)[number];
export const REVIEW_LABELS: Record<ReviewRating, string> = {
  known: "既知の傾向", new: "新しい気づき", verify: "要検証", incorrect: "解釈・分析が不適切"
};
export function jstDate(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
export function validDate(value: string): boolean {
  if (!/^20\d\d-\d\d-\d\d$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
const int = (x: unknown, min: number, max: number): x is number =>
  typeof x === "number" && Number.isSafeInteger(x) && x >= min && x <= max;
export function tripId(t: Pick<TripInput, "field" | "date" | "slot">): string {
  return `${t.field}_${t.date}_${t.slot}`;
}
export function validateTrip(t: TripInput, now = jstDate()): string | null {
  if ((t.field !== "mcl3" && t.field !== "tapiyota") || !RESEARCH_SLOTS.includes(t.slot)) return "実証フィールドまたは便を選択してください。";
  if (!validDate(t.date) || t.date > now) return "実施済みの正しい釣行日を選択してください。";
  if (t.source !== "captain" && t.source !== "personal") return "集計対象を選択してください。";
  if (!int(t.count, 0, 10000)) return "釣果数は0〜10000の整数で記録してください。";
  if (t.personMinutes !== null && !int(t.personMinutes, 1, 144000)) return "実釣人分は1〜144000の整数、または未記録にしてください。";
  if (t.measuredCount === null || t.largeCount === null) {
    if (t.measuredCount !== null || t.largeCount !== null) return "計測数と大型数は両方入力するか、両方未記録にしてください。";
  } else if (!int(t.measuredCount, 0, t.count) || !int(t.largeCount, 0, t.measuredCount)) {
    return "大型数 ≤ 計測数 ≤ 総釣果数となるように入力してください。";
  }
  if (t.maxSizeCm !== null && (typeof t.maxSizeCm !== "number" || !Number.isFinite(t.maxSizeCm) || t.maxSizeCm <= 0 || t.maxSizeCm > 500 || t.count === 0 || t.measuredCount === 0)) return "最大サイズを確認してください。";
  if (t.measuredCount !== null && t.largeCount !== null && t.maxSizeCm !== null &&
    ((t.largeCount > 0 && t.maxSizeCm < RESEARCH_FIELDS[t.field].largeCm) ||
     (t.measuredCount > 0 && t.largeCount === 0 && t.maxSizeCm >= RESEARCH_FIELDS[t.field].largeCm))) return "大型数と最大サイズが一致していません。";
  const tide = [t.risingCount, t.risingMinutes, t.fallingCount, t.fallingMinutes];
  if (tide.every(x => x === null)) return null;
  if (!int(t.risingCount, 0, t.count) || !int(t.fallingCount, 0, t.count) ||
    !int(t.risingMinutes, 0, 144000) || !int(t.fallingMinutes, 0, 144000) ||
    t.personMinutes === null || t.risingCount + t.fallingCount !== t.count ||
    t.risingMinutes + t.fallingMinutes !== t.personMinutes ||
    (t.risingMinutes === 0 && t.risingCount > 0) || (t.fallingMinutes === 0 && t.fallingCount > 0)) {
    return "潮位別内訳はすべて入力し、釣果と実釣人分の合計を一致させてください。不明な場合は4項目とも空欄にしてください。";
  }
  return null;
}

export type ResearchSelection = { field: ResearchField; source: TripInput["source"]; slot: ResearchSlot | "all"; month: string };
export type ResearchPeriod = { start: string; end: string };
function daysInMonth(y: number, m: number): number { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
function range(y: number, m: number, end: number): ResearchPeriod {
  const prefix = `${y}-${String(m).padStart(2,"0")}-`;
  return { start: prefix + "01", end: prefix + String(end).padStart(2,"0") };
}
export function matchedPeriods(month: string, now = jstDate()): { current: ResearchPeriod; previous: ResearchPeriod; dayCutoff: number } | null {
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month) || month > now.slice(0, 7)) return null;
  const [y,m] = month.split("-").map(Number);
  // Both windows cover the exact same day numbers, including leap-year and current partial-month comparisons.
  const dayCutoff = Math.min(daysInMonth(y,m), daysInMonth(y-1,m), month === now.slice(0,7) ? Number(now.slice(8,10)) : 31);
  return { current: range(y,m,dayCutoff), previous:range(y-1,m,dayCutoff), dayCutoff };
}
export function summarize(trips: ResearchTrip[]) {
  const count = trips.reduce((s,t) => s+t.count, 0);
  const effortTrips = trips.filter(t => t.personMinutes !== null);
  const tideTrips = effortTrips.filter(t => t.risingCount !== null && t.fallingCount !== null && t.risingMinutes !== null && t.fallingMinutes !== null);
  const effort = effortTrips.reduce((s,t)=>s+(t.personMinutes ?? 0), 0);
  const measured = trips.reduce((s,t)=>s+(t.measuredCount ?? 0),0);
  const large = trips.reduce((s,t)=>s+(t.largeCount ?? 0),0);
  const maxes = trips.flatMap(t=>t.maxSizeCm===null?[]:[t.maxSizeCm]);
  const counts = trips.map(t=>t.count).sort((a,b)=>a-b);
  const middle = Math.floor(counts.length/2);
  return {
    trips: trips.length, count, effortTrips: effortTrips.length, effortMinutes: effortTrips.length===trips.length && trips.length>0 ? effort : null,
    tideTrips: tideTrips.length,
    risingCount: tideTrips.reduce((s,t)=>s+(t.risingCount??0),0), risingMinutes:tideTrips.reduce((s,t)=>s+(t.risingMinutes??0),0),
    fallingCount: tideTrips.reduce((s,t)=>s+(t.fallingCount??0),0), fallingMinutes:tideTrips.reduce((s,t)=>s+(t.fallingMinutes??0),0),
    cpue: trips.length>0 && effortTrips.length===trips.length && effort>0 ? count/(effort/60) : null,
    measured,large,max:maxes.length?Math.max(...maxes):null,
    medianCount:counts.length?(counts.length%2?counts[middle]:(counts[middle-1]+counts[middle])/2):null,
    topTripShare:count>0?counts[counts.length-1]/count:null,
    largeMeasuredRate:measured>0?large/measured:null,
    largeLower:count>0?large/count:null,
    largeUpper:count>0?(large+count-measured)/count:null
  };
}
export const changePct = (old: number|null, current: number|null): number|null =>
  old !== null && current !== null && old > 0 ? (current/old-1)*100 : null;
export function analyzeResearch(trips: ResearchTrip[], selection: ResearchSelection, now=jstDate()) {
  const periods = matchedPeriods(selection.month, now);
  if (!periods) return null;
  const scoped=trips.filter(t => t.field===selection.field && t.source===selection.source &&
    (selection.slot==="all" || t.slot===selection.slot));
  const pick=(p:ResearchPeriod)=>scoped.filter(t=>t.date>=p.start&&t.date<=p.end);
  const previousTrips=pick(periods.previous), currentTrips=pick(periods.current);
  const previous=summarize(previousTrips), current=summarize(currentTrips);
  const both=previous.trips>0&&current.trips>0;
  const canAdjust=both && previous.tideTrips===previous.trips && current.tideTrips===current.trips &&
    previous.risingMinutes>0&&previous.fallingMinutes>0&&current.risingMinutes>0&&current.fallingMinutes>0 &&
    // Guard against a single trip driving the result; still exploratory, not a significance test.
    previousTrips.filter(t=>(t.risingMinutes??0)>0).length>=3 &&
    previousTrips.filter(t=>(t.fallingMinutes??0)>0).length>=3 &&
    currentTrips.filter(t=>(t.risingMinutes??0)>0).length>=3 &&
    currentTrips.filter(t=>(t.fallingMinutes??0)>0).length>=3;
  const rising=canAdjust ? { old:previous.risingCount/(previous.risingMinutes/60), current:current.risingCount/(current.risingMinutes/60) } : null;
  const falling=canAdjust ? { old:previous.fallingCount/(previous.fallingMinutes/60), current:current.fallingCount/(current.fallingMinutes/60) } : null;
  const weight=canAdjust?previous.risingMinutes/(previous.risingMinutes+previous.fallingMinutes):null;
  const adjusted=weight!==null&&rising&&falling ? weight*rising.current+(1-weight)*falling.current : null;
  const within=adjusted!==null&&previous.cpue!==null?adjusted-previous.cpue:null;
  const composition=adjusted!==null&&current.cpue!==null?current.cpue-adjusted:null;
  const sizeIncreaseConfirmed=previous.largeUpper!==null&&current.largeLower!==null&&current.largeLower>previous.largeUpper;
  const reversal=previous.cpue!==null&&current.cpue!==null&&rising&&falling&&current.cpue<previous.cpue&&rising.current>rising.old&&falling.current>falling.old;
  const findings = [];
  if (reversal) findings.push({ key:"composition-reversal", text:"全体の釣果効率は低下していますが、上げ潮・下げ潮それぞれの効率は上昇。潮位別の実釣時間構成と条件内の効率を分けて検証する価値があります。" });
  else if (canAdjust) findings.push({ key:"composition-adjusted", text:"前期の潮位別実釣時間構成を基準に標準化しました。条件構成が違う場合、全体の効率と補正後の効率は別の指標として扱います。" });
  else if (both) findings.push({ key:"effort-coverage", text:"前年と今年の記録数を比較できます。ただし、潮位別に十分な実釣時間と比較対象釣行（各条件3釣行以上）が揃っていないため、条件補正は行いません。" });
  else findings.push({ key:"baseline-needed", text:"比較期間の片方または両方に釣行記録がありません。前年の記録を追加するか、今後の比較に向けて蓄積してください。" });
  if (previous.largeMeasuredRate!==null&&current.largeMeasuredRate!==null&&current.largeMeasuredRate>previous.largeMeasuredRate) {
    findings.push({ key:"size-coverage",text:sizeIncreaseConfirmed?"未計測魚を含めた極端な仮定でも、今回の記録内の大型率の下限が前期上限を上回ります。測定方法と対象範囲を確認してください。":"計測魚の大型率は増えていますが、未計測の魚を含む全釣果の大型率が増えたかは判定できません。" });
  }
  return { version:RESEARCH_VERSION, selection, periods, previous,current,canAdjust,rising,falling,adjusted,within,composition,observedChange:both?changePct(previous.count,current.count):null,cpueChange:changePct(previous.cpue,current.cpue),adjustedChange:changePct(previous.cpue,adjusted), findings, recordIds:{previous:previousTrips.map(t=>t.id).sort(),current:currentTrips.map(t=>t.id).sort()},recordRevisions:[...previousTrips,...currentTrips].map(t=>({id:t.id,revision:t.revision??null})).sort((a,b)=>a.id.localeCompare(b.id)) };
}
export type ResearchAnalysis=NonNullable<ReturnType<typeof analyzeResearch>>;


// Daily review uses only explicit, account-owned catch records; no location or photo data.
export type ResearchCatchCandidate = {
  id: string; caughtAt: string; date: string; field: ResearchField; sizeCm: number | null; personal: boolean;
};
const researchFishAliases: Record<ResearchField, string[]> = {
  mcl3: ["マダイ","真鯛","まだい","真ダイ","red sea bream","red seabream","red_sea_bream"],
  tapiyota: ["クロダイ","黒鯛","くろだい","チヌ","ちぬ","black sea bream","black seabream","black_sea_bream"]
};
export function researchDateFromTimestamp(value: unknown): string | null {
  // Require the actual recorded time and an explicit timezone; never substitute today's date.
  let d: Date;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value) && validDate(value.slice(0,10))) d = new Date(value);
  else if (value instanceof Date) d = value;
  else if (value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function") {
    try { d = value.toDate(); } catch { return null; }
  } else return null;
  if (!(d instanceof Date) || !Number.isFinite(d.getTime())) return null;
  const date = jstDate(d);
  return validDate(date) && date <= jstDate() ? date : null;
}
export function normalizeResearchCatch(id: string, raw: Record<string,unknown>, uid: string): ResearchCatchCandidate | null {
  if (!id || !uid || raw.userId !== uid) return null;
  const date = researchDateFromTimestamp(raw.caughtAt);
  if (!date || typeof raw.fishType !== "string") return null;
  const name = raw.fishType.normalize("NFKC").trim().toLowerCase().replace(/\s+/g," ");
  const field = (Object.keys(researchFishAliases) as ResearchField[]).find(key => researchFishAliases[key].includes(name));
  if (!field) return null;
  const time = raw.caughtAt;
  // researchDateFromTimestamp accepted only an explicit timestamp.
  const caughtAt = typeof time === "string" ? new Date(time).toISOString() : time instanceof Date ? time.toISOString() : (time as {toDate:()=>Date}).toDate().toISOString();
  const sizeCm = typeof raw.sizeCm === "number" && Number.isFinite(raw.sizeCm) && raw.sizeCm > 0 && raw.sizeCm <= 500 ? raw.sizeCm : null;
  const actual = typeof raw.actualAnglerUserId === "string" && raw.actualAnglerUserId ? raw.actualAnglerUserId : raw.userId;
  const posted = typeof raw.postedByUserId === "string" && raw.postedByUserId ? raw.postedByUserId : raw.userId;
  return {id,caughtAt,date,field,sizeCm,personal:raw.isProxyPost!==true && actual===uid && posted===uid};
}
export function researchCandidatesForTrip(items: ResearchCatchCandidate[], date: string, field: ResearchField, source: TripInput["source"]) {
  const seen = new Set<string>();
  return items.filter(item => {
    if(item.date!==date || item.field!==field || (source==="personal" && !item.personal) || seen.has(item.id)) return false;
    seen.add(item.id); return true;
  }).sort((a,b)=>a.caughtAt.localeCompare(b.caughtAt)||a.id.localeCompare(b.id));
}
export function summarizeResearchSelection(items: ResearchCatchCandidate[], ids: string[], field: ResearchField) {
  const selected = new Set(ids), seen = new Set<string>(), sizes:number[]=[];
  let count=0;
  for(const item of items) {
    if(item.field!==field || !selected.has(item.id) || seen.has(item.id)) continue;
    seen.add(item.id); count++;
    if(item.sizeCm!==null) sizes.push(item.sizeCm);
  }
  return {count, measuredCount:sizes.length, largeCount:sizes.filter(size=>size>=RESEARCH_FIELDS[field].largeCm).length, maxSizeCm:sizes.length?Math.max(...sizes):null};
}
export function calculatePersonMinutes(people: number, minutes: number): number | null {
  if(!Number.isSafeInteger(people)||people<1||!Number.isSafeInteger(minutes)||minutes<1) return null;
  const result=people*minutes;
  return Number.isSafeInteger(result)&&result<=144000?result:null;
}
export function formatResearchPost(t: TripInput): string {
  const f=RESEARCH_FIELDS[t.field];
  const lines=[`【${f.label}｜${t.date} ${SLOT_LABELS[t.slot]}】`,`${f.fish} ${t.source==="captain"?"船中釣果":"本人釣果"}：${t.count}匹`];
  if(t.maxSizeCm!==null) lines.push(`記録上の最大サイズ：${t.maxSizeCm}cm`);
  if(t.measuredCount!==null&&t.largeCount!==null&&t.measuredCount>0) lines.push(`${f.largeCm}cm以上：${t.largeCount}匹（計測した${t.measuredCount}匹のうち）`);
  return [...lines,"釣果記録・分析：TSURILOGUE","https://www.tsurilogue.com/ja","#TSURILOGUE #釣果 #"+f.method].join("\n");
}
