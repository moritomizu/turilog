// Read-only, privacy-minimized projections and deterministic growth calculations.
// All calendar windows use JST; a catch is credited to its poster, not its recipient.
export type GrowthRow = { id: string; data: Record<string, unknown> };
export type AccountDates = { registeredAt: string | null; lastLoginAt: string | null };
export type GrowthUser = {
  uid: string; name: string; email: string; plan: string; internal: boolean;
  registeredAt: string | null; lastLoginAt: string | null; registrationSource: "auth" | "profile" | "unknown";
  onboarding: boolean; source: string; totalPosts: number; periodPosts: number;
  firstPostAt: string | null; lastPostAt: string | null; receivedProxyPosts: number;
};
export type GrowthPost = {
  id: string; ownerId: string; posterId: string; createdAt: string | null; caughtAt: string | null;
  fishType: string; sizeCm: number | null; public: boolean; proxy: boolean; group: boolean; tournament: boolean;
};
export const DAY = 86400000;
const JST = 9 * 3600000;
export const USER_FIELDS = ["displayName", "email", "subscriptionPlan", "authCreatedAt", "lastLoginAt", "onboardingCompleted", "acquisition.utmSource", "acquisition.ref"];
export const POST_FIELDS = ["userId", "postedByUserId", "createdAt", "caughtAt", "fishType", "sizeCm", "isPublic", "isProxyPost", "groupIds", "primaryGroupId", "tournamentId"];

function safeString(value: unknown, max = 180) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
export function validDate(value: unknown): string | null {
  if (!(typeof value === "string" || value instanceof Date)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
export function authDate(value: unknown): string | null {
  const ms = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return null;
  return validDate(new Date(ms));
}
export function postProjection(row: GrowthRow): GrowthPost {
  const d = row.data;
  const ownerId = safeString(d.userId, 128);
  const posterId = safeString(d.postedByUserId, 128) || ownerId;
  return {
    id: row.id, ownerId, posterId, createdAt: validDate(d.createdAt), caughtAt: validDate(d.caughtAt),
    fishType: safeString(d.fishType, 100), sizeCm: typeof d.sizeCm === "number" && Number.isFinite(d.sizeCm) && d.sizeCm >= 0 ? d.sizeCm : null,
    public: d.isPublic === true, proxy: d.isProxyPost === true || (posterId !== ownerId),
    group: (Array.isArray(d.groupIds) && d.groupIds.length > 0) || (typeof d.primaryGroupId === "string" && !!d.primaryGroupId), tournament: typeof d.tournamentId === "string" && !!d.tournamentId
  };
}
function startOfDay(now: number) { return Math.floor((now + JST) / DAY) * DAY - JST; }
function dayKey(ms: number) { return new Date(ms + JST).toISOString().slice(0, 10); }
function inWindow(value: string | null, start: number, end: number) {
  const n = value ? Date.parse(value) : NaN;
  return n >= start && n <= end;
}
function sourceLabel(value: unknown) {
  // Avoid displaying arbitrary URLs, query strings, or unbounded free text as acquisition labels.
  if (!value || typeof value !== "object") return "不明";
  const d = value as Record<string, unknown>;
  const s = safeString(d.utmSource || d.ref, 80);
  return /^[a-zA-Z0-9_\-.]+$/.test(s) ? s : "不明";
}
export function buildGrowthSnapshot(input: {
  users: GrowthRow[]; catches: GrowthRow[]; dates: Map<string, AccountDates>;
  internalIds: Set<string>; days: 30 | 60 | 90; now: number; includeInternal: boolean;
}) {
  const { now, days } = input;
  const start = startOfDay(now) - (days - 1) * DAY;
  const posts = input.catches.map(postProjection);
  const byPoster = new Map<string, GrowthPost[]>();
  const received = new Map<string, number>();
  for (const post of posts) {
    if (post.posterId) {
      const list = byPoster.get(post.posterId) ?? [];
      list.push(post);
      byPoster.set(post.posterId, list);
    }
    if (post.proxy && post.ownerId && post.ownerId !== post.posterId) {
      received.set(post.ownerId, (received.get(post.ownerId) ?? 0) + 1);
    }
  }
  const users: GrowthUser[] = input.users.map(({ id, data }) => {
    const auth = input.dates.get(id);
    const registeredAt = auth?.registeredAt ?? validDate(data.authCreatedAt);
    const lastLoginAt = auth?.lastLoginAt ?? validDate(data.lastLoginAt);
    const all = byPoster.get(id) ?? [];
    const dated = all.flatMap(p => p.createdAt && Date.parse(p.createdAt) <= now ? [p.createdAt] : []).sort();
    const plan = safeString(data.subscriptionPlan, 40) || "free";
    return {
      uid: id, name: safeString(data.displayName, 150), email: safeString(data.email, 254), plan,
      internal: plan === "tester" || input.internalIds.has(id), registeredAt, lastLoginAt,
      registrationSource: auth?.registeredAt ? "auth" : registeredAt ? "profile" : "unknown",
      onboarding: data.onboardingCompleted === true, source: sourceLabel(data.acquisition),
      totalPosts: all.length, periodPosts: dated.filter(d => inWindow(d, start, now)).length,
      firstPostAt: dated[0] ?? null, lastPostAt: dated[dated.length - 1] ?? null,
      receivedProxyPosts: received.get(id) ?? 0
    };
  });
  const profileIds = new Set(users.map(u => u.uid));
  const filtered = users.filter(u => input.includeInternal || !u.internal);
  const allowedIds = new Set(filtered.map(u => u.uid));
  const periodPosts = posts.filter(p => allowedIds.has(p.posterId) && inWindow(p.createdAt, start, now));
  const registrations = filtered.filter(u => inWindow(u.registeredAt, start, now));
  // Cohorts: only accounts with the full observation window are in the denominator.
  // Use current surviving records, not fabricated historical event data.
  function cohort(windowDays: number, nth: number) {
    const cohortStart = startOfDay(now) - 89 * DAY;
    const eligible = filtered.filter(u => inWindow(u.registeredAt, cohortStart, now) && now - Date.parse(u.registeredAt!) >= windowDays * DAY);
    const converted = eligible.filter(u => {
      const reg = Date.parse(u.registeredAt!);
      return (byPoster.get(u.uid) ?? []).filter(p => inWindow(p.createdAt, reg, reg + windowDays * DAY)).length >= nth;
    });
    return { eligible: eligible.length, converted: converted.length, percentage: eligible.length ? Math.round(1000 * converted.length / eligible.length) / 10 : null };
  }
  const dayCounts = new Map<string, { registrations: number; posts: number }>();
  for (let t = start; t <= now; t += DAY) dayCounts.set(dayKey(t), { registrations: 0, posts: 0 });
  for (const u of registrations) {
    const row = dayCounts.get(dayKey(Date.parse(u.registeredAt!)));
    if (row) row.registrations++;
  }
  for (const p of periodPosts) {
    const row = dayCounts.get(dayKey(Date.parse(p.createdAt!)));
    if (row) row.posts++;
  }
  const sources = new Map<string, { registrations: number; posted: number }>();
  for (const u of registrations) {
    const row = sources.get(u.source) ?? { registrations: 0, posted: 0 };
    row.registrations++;
    if (u.totalPosts > 0) row.posted++;
    sources.set(u.source, row);
  }
  const summary = {
    profiles: filtered.length, internalProfiles: users.filter(u => u.internal).length,
    registrations: registrations.length, unknownRegistrationDates: filtered.filter(u => !u.registeredAt).length,
    profileDateCount: filtered.filter(u => u.registrationSource === "profile").length,
    postingUsers: filtered.filter(u => u.periodPosts > 0).length,
    posts: periodPosts.length, loginUsers: filtered.filter(u => inWindow(u.lastLoginAt, start, now)).length,
    unknownLoginDates: filtered.filter(u => !u.lastLoginAt).length,
    firstPostRate: cohort(7, 1), repeatPostRate: cohort(60, 2),
    unknownPostDates: posts.filter(p => allowedIds.has(p.posterId) && !p.createdAt).length,
    orphanPosts: posts.filter(p => !profileIds.has(p.posterId)).length,
    days, from: new Date(start).toISOString(), to: new Date(now).toISOString(),
    daily: [...dayCounts.entries()].map(([date, values]) => ({ date, ...values })),
    sources: [...sources.entries()].map(([source, values]) => ({ source, ...values })).sort((a,b) => b.registrations - a.registrations)
  };
  return { summary, users: filtered };
}
export type GrowthSummary = ReturnType<typeof buildGrowthSnapshot>["summary"];

export function filterGrowthUsers(users: GrowthUser[], query: string, status: string) {
  const q = query.trim().toLowerCase();
  return users.filter(u => (!q || [u.uid, u.name, u.email].some(v => v.toLowerCase().includes(q))) &&
    (status === "all" || (status === "posting" && u.periodPosts > 0) || (status === "never" && u.totalPosts === 0) ||
      (status === "inactive" && u.totalPosts > 0 && u.periodPosts === 0)))
    .sort((a,b) => (b.lastPostAt ?? "").localeCompare(a.lastPostAt ?? "") ||
      (b.registeredAt ?? "").localeCompare(a.registeredAt ?? "") || a.uid.localeCompare(b.uid));
}
