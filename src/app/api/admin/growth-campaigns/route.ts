import { NextResponse } from "next/server";
import { requireGrowthAdmin } from "@/lib/server/adminAccess";
import { getErrorStatus } from "@/lib/server/firebaseRest";
import { campaignOverview, previewCampaign, sendCampaign } from "@/lib/server/growthCampaignData";
import { normalizeDraft } from "@/lib/growthCampaigns";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const response = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" } });
function failure(error: unknown) {
  const status = getErrorStatus(error);
  const message = status === 401 ? "ログイン情報を確認できません。" : status === 403 || status === 409 || status === 400
    ? (error instanceof Error ? error.message : "実行できません。") : status === 503 ? "現在の集計上限を超えました。" : "処理に失敗しました。送信操作を行った場合は、必ず履歴を確認してください。";
  return response({ error: message }, status);
}
export async function GET(request: Request) {
  try {
    const { requesterUid, accessToken } = await requireGrowthAdmin(request);
    return response(await campaignOverview(accessToken, requesterUid));
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    const { requesterUid, accessToken } = await requireGrowthAdmin(request);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || !["preview", "send"].includes(body.action)) return response({ error: "操作内容を確認してください。" }, 400);
    const draft = normalizeDraft(body.draft);
    if (body.action === "preview") return response(await previewCampaign(accessToken, requesterUid, draft));
    if (body.confirmed !== true) return response({ error: "配信の確認が必要です。" }, 400);
    return response(await sendCampaign(accessToken, requesterUid, draft, body.challenge));
  } catch (error) { return failure(error); }
}
