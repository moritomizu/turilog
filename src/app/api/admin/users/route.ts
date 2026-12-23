import { NextResponse } from "next/server";
import {
  getBearerToken,
  getErrorStatus,
  getFirestoreDocument,
  getServiceAccountAccessToken,
  patchFirestoreDocument,
  runFirestoreQuery,
  verifyFirebaseIdToken
} from "@/lib/server/firebaseRest";
import type { SubscriptionPlan } from "@/types";

export const runtime = "nodejs";

const GRANTABLE_PLANS: SubscriptionPlan[] = ["premium", "organizer", "groupPro"];
const PLAN_LABELS: Partial<Record<SubscriptionPlan, string>> = {
  premium: "Premium",
  organizer: "Organizer",
  groupPro: "Group Pro"
};

export async function GET(request: Request) {
  try {
    const { requesterUid, accessToken } = await requireAdmin(request);
    const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
    const users = await findUsers(query, accessToken);
    // Resolve only returned users; isolated grants are not part of subscriptions.
    const result = await Promise.all(users.map(async (user) => ({
      ...user,
      catchResearchEnabled: await readCatchResearchGrant(user.uid, accessToken)
    })));
    return NextResponse.json({ users: result, requesterUid });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "ユーザーを取得できませんでした。" },
      { status: getErrorStatus(error) }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const { requesterUid, accessToken } = await requireAdmin(request);
    const body = (await request.json()) as Record<string, unknown>;
    const userId = typeof body.userId === "string" ? body.userId.trim() : "";
    const plan = typeof body.plan === "string" ? (body.plan as SubscriptionPlan) : "";
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(userId)) return NextResponse.json({ error: "対象ユーザーを指定してください。" }, { status: 400 });
    if (typeof body.enabled !== "boolean") return NextResponse.json({ error: "付与または解除を指定してください。" }, { status: 400 });
    const enabled = body.enabled;
    const isResearch = body.feature === "catchIntelligence";
    if ((body.feature !== undefined && !isResearch) || (isResearch && body.plan !== undefined) || (!isResearch && !GRANTABLE_PLANS.includes(plan as SubscriptionPlan))) {
      return NextResponse.json({ error: "付与できない機能です。" }, { status: 400 });
    }

    const current = await getFirestoreDocument(`users/${userId}`, accessToken);
    if (!current) return NextResponse.json({ error: "対象ユーザーが見つかりません。" }, { status: 404 });

    if (isResearch) {
      await patchFirestoreDocument(`catchResearchAccess/${userId}`, {
        enabled,
        updatedAt: new Date(),
        updatedBy: requesterUid
      }, accessToken);
      return NextResponse.json({
        user: { ...toAdminUser(userId, current), catchResearchEnabled: enabled },
        message: enabled ? "Catch Intelligenceの利用を許可しました。" : "Catch Intelligenceの利用許可を解除しました。"
      });
    }
    const catchResearchEnabled = await readCatchResearchGrant(userId, accessToken);
    const selectedPlan = plan as SubscriptionPlan;
    const existing = normalizeGrantedPlans(current.adminGrantedPlans);
    const next = enabled ? [...new Set([...existing, selectedPlan])] : existing.filter((item) => item !== selectedPlan);
    await patchFirestoreDocument(
      `users/${userId}`,
      {
        adminGrantedPlans: next,
        adminGrantUpdatedAt: new Date(),
        adminGrantUpdatedBy: requesterUid
      },
      accessToken
    );

    return NextResponse.json({
      user: { ...toAdminUser(userId, { ...current, adminGrantedPlans: next }), catchResearchEnabled },
      message: enabled
        ? `${PLAN_LABELS[selectedPlan]}機能を付与しました。`
        : `${PLAN_LABELS[selectedPlan]}機能の付与を解除しました。`
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "機能付与を更新できませんでした。" },
      { status: getErrorStatus(error) }
    );
  }
}

async function requireAdmin(request: Request) {
  const requester = await verifyFirebaseIdToken(getBearerToken(request));
  const accessToken = await getServiceAccountAccessToken();
  const profile = await getFirestoreDocument(`users/${requester.uid}`, accessToken);
  const adminUids = (process.env.NEXT_PUBLIC_ADMIN_UIDS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (profile?.subscriptionPlan !== "tester" && !adminUids.includes(requester.uid)) {
    const error = new Error("管理者のみ利用できます。") as Error & { status?: number };
    error.status = 403;
    throw error;
  }
  return { requesterUid: requester.uid, accessToken };
}

async function readCatchResearchGrant(userId: string, accessToken: string) {
  const grant = await getFirestoreDocument(`catchResearchAccess/${encodeURIComponent(userId)}`, accessToken);
  return grant?.enabled === true;
}

async function findUsers(query: string, accessToken: string) {
  const normalized = query.toLowerCase();
  if (/^[A-Za-z0-9_-]{1,128}$/.test(query)) {
    const direct = await getFirestoreDocument(`users/${query}`, accessToken);
    if (direct) return [toAdminUser(query, direct)];
  }
  if (query.includes("@")) {
    // Exact email search works even when the user is past the initial 200 results.
    const emails = [...new Set([query, normalized])];
    const exact = await runFirestoreQuery({
      from: [{ collectionId: "users" }],
      where: { fieldFilter: {
        field: { fieldPath: "email" }, op: "IN",
        value: { arrayValue: { values: emails.map(email => ({ stringValue: email })) } }
      }},
      limit: 50
    }, accessToken);
    if (exact.length) return exact.map(row => toAdminUser(row.id, row.data));
  }

  const rows = await runFirestoreQuery(
    {
      from: [{ collectionId: "users" }],
      limit: 200
    },
    accessToken
  );
  return rows
    .map((row) => toAdminUser(row.id, row.data))
    .filter((user) => {
      if (!query) return true;
      return [user.uid, user.email, user.displayName].some((value) => value.toLowerCase().includes(normalized));
    })
    .slice(0, 50);
}

function toAdminUser(uid: string, data: Record<string, unknown>) {
  return {
    uid,
    displayName: typeof data.displayName === "string" ? data.displayName : "",
    email: typeof data.email === "string" ? data.email : "",
    avatarUrl: typeof data.avatarUrl === "string" ? data.avatarUrl : "",
    subscriptionPlan: typeof data.subscriptionPlan === "string" ? data.subscriptionPlan : "free",
    subscriptionStatus: typeof data.subscriptionStatus === "string" ? data.subscriptionStatus : "none",
    adminGrantedPlans: normalizeGrantedPlans(data.adminGrantedPlans)
  };
}

function normalizeGrantedPlans(value: unknown): SubscriptionPlan[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is SubscriptionPlan => item === "free" || item === "premium" || item === "organizer" || item === "groupPro" || item === "tester");
}
