import { NextResponse } from "next/server";
import { configuredAdminIds, requireGrowthAdmin } from "@/lib/server/adminAccess";
import { getErrorStatus } from "@/lib/server/firebaseRest";
import { getGrowthData, getUserFeatureCounts } from "@/lib/server/growthData";
import { buildGrowthSnapshot, filterGrowthUsers, postProjection } from "@/lib/growthAnalytics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const PAGE_SIZE = 25;
const POST_PAGE_SIZE = 20;
const HEADERS = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };
const response = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: HEADERS });

function pageNumber(value: string | null) {
  const page = Number(value || 1);
  return Number.isSafeInteger(page) && page > 0 ? Math.min(page, 10000) : 1;
}

export async function GET(request: Request) {
  try {
    // Never trust a client-supplied UID, profile or plan to authorize reads.
    const { accessToken } = await requireGrowthAdmin(request);
    const params = new URL(request.url).searchParams;
    const uid = params.get("uid");
    if (uid !== null && !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return response({ error: "ユーザーIDが正しくありません。" }, 400);
    const rawDays = params.get("days");
    const days = rawDays === "60" ? 60 : rawDays === "90" ? 90 : 30;
    const data = await getGrowthData(accessToken);
    const internalIds = new Set([...configuredAdminIds(), ...(process.env.GROWTH_INTERNAL_UIDS ?? "").split(",").map(v => v.trim()).filter(Boolean)]);
    const snapshot = buildGrowthSnapshot({
      ...data, days, now: data.loadedAt, internalIds,
      includeInternal: uid !== null || params.get("includeInternal") === "true"
    });
    if (uid !== null) {
      const user = snapshot.users.find(u => u.uid === uid);
      if (!user) return response({ error: "対象ユーザーが見つかりません。" }, 404);
      const allPosts = data.catches.map(postProjection).filter(p => p.ownerId === uid || p.posterId === uid)
        .sort((a,b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || a.id.localeCompare(b.id));
      const page = Math.min(pageNumber(params.get("postPage")), Math.max(1, Math.ceil(allPosts.length / POST_PAGE_SIZE)));
      const posts = allPosts.slice((page - 1) * POST_PAGE_SIZE, page * POST_PAGE_SIZE).map(p => ({
        // Explicit allowlist; no private free-text, image URL, location, access token,
        // other user identifiers, or boat/tournament member personal information.
        id: p.id, fishType: p.fishType, sizeCm: p.sizeCm, createdAt: p.createdAt, caughtAt: p.caughtAt,
        public: p.public, group: p.group, tournament: p.tournament,
        relation: p.proxy && p.posterId === uid && p.ownerId !== uid ? "sentProxy" :
          p.proxy && p.ownerId === uid && p.posterId !== uid ? "receivedProxy" : "own"
      }));
      const features = await getUserFeatureCounts(uid, accessToken);
      return response({ user, posts, features, postPage: page, postTotal: allPosts.length, postPageSize: POST_PAGE_SIZE, authAvailable: data.authAvailable, loadedAt: data.loadedAt });
    }
    const status = params.get("status") ?? "all";
    if (!["all", "posting", "never", "inactive"].includes(status)) return response({ error: "絞り込み条件が正しくありません。" }, 400);
    const filtered = filterGrowthUsers(snapshot.users, (params.get("q") ?? "").slice(0, 254), status);
    const page = Math.min(pageNumber(params.get("page")), Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
    return response({
      summary: snapshot.summary, users: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
      page, pageSize: PAGE_SIZE, total: filtered.length, authAvailable: data.authAvailable, loadedAt: data.loadedAt
    });
  } catch (error) {
    const status = getErrorStatus(error);
    // Do not return raw upstream errors (possible service credentials/project data).
    return response({ error: status === 401 ? "ログイン情報を確認できません。" :
      status === 403 ? "管理者のみ利用できます。" :
      status === 503 ? "データ量が現在の集計上限を超えています。運営者にご確認ください。" :
      "利用状況を取得できませんでした。少し時間をおいて再試行してください。" }, status);
  }
}
