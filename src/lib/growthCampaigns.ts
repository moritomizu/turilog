// Campaign rules shared by the server, UI and offline tests.
import { DAY, type GrowthUser } from "./growthAnalytics";

export const SEGMENTS = [
  { id: "newNever", label: "登録から7日以内・投稿なし" },
  { id: "olderNever", label: "登録から8日以上・投稿なし" },
  { id: "never", label: "投稿なし（登録日不明を含む）" },
  { id: "single", label: "投稿1回のみ" },
  { id: "inactive", label: "最終投稿から60日以上" },
  { id: "all", label: "一般ユーザー全員" }
] as const;
export type Segment = typeof SEGMENTS[number]["id"];
export const DESTINATIONS = [
  { path: "/post", label: "釣果を投稿" },
  { path: "/catches", label: "釣果一覧" },
  { path: "/analysis", label: "釣果分析" },
  { path: "/ranking", label: "ランキング" },
  { path: "/groups", label: "グループ" },
  { path: "/tournaments", label: "釣り大会" },
  { path: "/ai-report", label: "AIレポート" },
  { path: "/", label: "ホーム" }
] as const;
export const MAX_BATCH = 50;
export const COOLDOWN_DAYS = 7;
export const MEASUREMENT_DAYS = 7;
export type CampaignDraft = { segment: Segment; title: string; body: string; destination: string; push: boolean; test: boolean };
export type AudienceMember = { uid: string; pushToken: string | null };
export type CampaignPrefs = { inbox: boolean; push: boolean; token: string | null };
export type InboxItem = { id: string; title: string; body: string; destination: string; createdAt: string; readAt: string | null; clickedAt: string | null; pushOpenedAt: string | null; test: boolean };
export function eligibleSegment(user: GrowthUser, segment: Segment, now: number) {
  if (user.internal) return false;
  const age = user.registeredAt ? now - Date.parse(user.registeredAt) : NaN;
  switch (segment) {
    case "all": return true;
    case "newNever": return user.totalPosts === 0 && age >= 0 && age < 8 * DAY;
    case "olderNever": return user.totalPosts === 0 && age >= 8 * DAY;
    case "never": return user.totalPosts === 0;
    case "single": return user.totalPosts === 1;
    case "inactive": return user.totalPosts > 0 && !!user.lastPostAt && now - Date.parse(user.lastPostAt) >= 60 * DAY;
  }
}
export function normalizeDraft(raw: unknown): CampaignDraft {
  const value = raw as Partial<CampaignDraft> | null;
  if (!value || !SEGMENTS.some(s => s.id === value.segment) ||
    typeof value.title !== "string" || typeof value.body !== "string" ||
    !value.title.trim() || value.title.trim().length > 80 || !value.body.trim() || value.body.trim().length > 180 ||
    !DESTINATIONS.some(d => d.path === value.destination) ||
    typeof value.push !== "boolean" || typeof value.test !== "boolean") {
    throw Object.assign(new Error("配信内容を確認してください。"), { status: 400 });
  }
  return { segment: value.segment!, title: value.title.trim(), body: value.body.trim(), destination: value.destination!, push: value.push, test: value.test };
}
export function validCampaignId(id: unknown): id is string {
  return typeof id === "string" && /^[a-f0-9-]{36}$/.test(id);
}
export function validDeliveryId(id: unknown): id is string {
  return typeof id === "string" && /^[a-f0-9]{64}$/.test(id);
}
export function prefsFrom(data: Record<string, unknown> | null): CampaignPrefs {
  const inbox = data?.inbox === true;
  return { inbox, push: inbox && data?.push === true, token: typeof data?.token === "string" ? data.token : null };
}
export function progressMetric(records: Array<{ uid: string; createdAt: string }>, posts: Array<{ posterId: string; createdAt: string | null }>, now: number) {
  const byUser = new Map<string, number[]>();
  for (const post of posts) {
    if (!post.createdAt) continue;
    const times = byUser.get(post.posterId) ?? [];
    times.push(Date.parse(post.createdAt)); byUser.set(post.posterId, times);
  }
  return records.filter(r => {
    const start = Date.parse(r.createdAt);
    return (byUser.get(r.uid) ?? []).some(t => t > start && t <= Math.min(now, start + MEASUREMENT_DAYS * DAY));
  }).length;
}
