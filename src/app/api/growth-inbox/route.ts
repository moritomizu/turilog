import { NextResponse } from "next/server";
import { getBearerToken, getErrorStatus, getServiceAccountAccessToken, verifyFirebaseIdToken } from "@/lib/server/firebaseRest";
import { markItem, updatePrefs, userInbox, userPushSetup } from "@/lib/server/growthCampaignData";
import { validDeliveryId } from "@/lib/growthCampaigns";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const response = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" } });
async function authorized(request: Request) {
  const { uid } = await verifyFirebaseIdToken(getBearerToken(request));
  const accessToken = await getServiceAccountAccessToken();
  return { uid, accessToken };
}
function failure(error: unknown) {
  const status = getErrorStatus(error);
  return response({ error: status === 401 ? "ログインが必要です。" : [400, 404].includes(status) && error instanceof Error ? error.message : "通知を取得・更新できませんでした。" }, status);
}
export async function GET(request: Request) {
  try {
    const { uid, accessToken } = await authorized(request);
    const params = new URL(request.url).searchParams;
    if (params.get("setup") === "1") return response(await userPushSetup(uid, accessToken));
    return response(await userInbox(uid, accessToken, params.get("summary") === "1"));
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    const { uid, accessToken } = await authorized(request);
    const input = await request.json().catch(() => null);
    if (!input || typeof input !== "object") return response({ error: "操作内容を確認してください。" }, 400);
    if (["read", "click", "pushOpen"].includes(input.action)) {
      if (!validDeliveryId(input.id)) return response({ error: "通知IDが正しくありません。" }, 400);
      return response(await markItem(uid, input.id, input.action, accessToken));
    }
    await updatePrefs(uid, input, accessToken);
    if (input.setupOnly === true) return response(await userPushSetup(uid, accessToken));
    return response(await userInbox(uid, accessToken, false));
  } catch (error) { return failure(error); }
}
