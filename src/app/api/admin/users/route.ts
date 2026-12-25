import { NextResponse } from "next/server";
import {
  getErrorStatus,
  getFirestoreDocument,
  patchFirestoreDocument,
  runFirestoreQuery
} from "@/lib/server/firebaseRest";
import { requireAdmin } from "@/lib/server/adminAccess";
import type { SubscriptionPlan } from "@/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PAGE_SIZE = 25;
const SEARCH_LIMIT = 3000;

const GRANTABLE_PLANS: SubscriptionPlan[] = ["premium", "organizer", "groupPro"];
const PLAN_LABELS: Partial<Record<SubscriptionPlan, string>> = {
  premium: "Premium",
  organizer: "Organizer",
  groupPro: "Group Pro"
};

export async function GET(request: Request) {
  try {
    const { requesterUid, accessToken } = await requireAdmin(request);
    const params = new URL(request.url).searchParams;
    const query = (params.get("q") ?? "").trim().slice(0, 254);
    const requestedPage = Number(params.get("page") ?? 1);
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 1000) : 1;
    const { users, hasMore, searchLimited } = await findUsers(query, page, accessToken);
    // Resolve only returned users; isolated grants are not part of subscriptions.
    const result = await Promise.all(users.map(async (user) => ({
      ...user,
      catchResearchEnabled: await readCatchResearchGrant(user.uid, accessToken)
    })));
    return NextResponse.json({ users: result, requesterUid, page, hasMore, searchLimited }, { headers: { "Cache-Control": "private, no-store" } });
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

async function readCatchResearchGrant(userId: string, accessToken: string) {
  const grant = await getFirestoreDocument(`catchResearchAccess/${encodeURIComponent(userId)}`, accessToken);
  return grant?.enabled === true;
}

async function findUsers(query: string, page: number, accessToken: string) {
  const normalized = query.toLowerCase();
  const fields = ["displayName", "email", "avatarUrl", "subscriptionPlan", "subscriptionStatus", "adminGrantedPlans"].map(fieldPath => ({ fieldPath }));
  const select = { fields };
  const from = [{ collectionId: "users" }];
  if (/^[A-Za-z0-9_-]{1,128}$/.test(query)) {
    const direct = await getFirestoreDocument(`users/${query}`, accessToken);
    if (direct) return { users: page === 1 ? [toAdminUser(query, direct)] : [], hasMore: false, searchLimited: false };
  }
  if (query.includes("@")) {
    const emails = [...new Set([query, normalized])];
    const exact = await runFirestoreQuery({
      from, select,
      where: { fieldFilter: {
        field: { fieldPath: "email" }, op: "IN",
        value: { arrayValue: { values: emails.map(email => ({ stringValue: email })) } }
      }},
      limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE
    }, accessToken);
    if (exact.length) return { users: exact.slice(0, PAGE_SIZE).map(row => toAdminUser(row.id, row.data)), hasMore: exact.length > PAGE_SIZE, searchLimited: false };
  }
  if (!query) {
    const rows = await runFirestoreQuery({ from, select, orderBy: [{field: {fieldPath:"__name__"}, direction:"ASCENDING"}], offset: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE + 1 }, accessToken);
    return { users: rows.slice(0, PAGE_SIZE).map(row => toAdminUser(row.id, row.data)), hasMore: rows.length > PAGE_SIZE, searchLimited: false };
  }
  // Firestore has no case-insensitive substring operator. Bound this read and
  // report incomplete results explicitly; UID/email exact lookups remain uncapped.
  const rows = await runFirestoreQuery({ from, select, limit: SEARCH_LIMIT + 1 }, accessToken);
  const filtered = rows.slice(0, SEARCH_LIMIT).map(row => toAdminUser(row.id, row.data))
    .filter(user => [user.uid, user.email, user.displayName].some(value => value.toLowerCase().includes(normalized)));
  return { users: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), hasMore: filtered.length > page * PAGE_SIZE, searchLimited: rows.length > SEARCH_LIMIT };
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
