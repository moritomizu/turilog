import { getBearerToken, getFirestoreDocument, getServiceAccountAccessToken, verifyFirebaseIdToken } from "./firebaseRest";

export function configuredAdminIds() {
  return new Set((process.env.NEXT_PUBLIC_ADMIN_UIDS ?? "").split(",").map(v => v.trim()).filter(Boolean));
}

export function isAdminAccount(uid: string, profile: Record<string, unknown> | null, configured: Set<string>) {
  // This is the existing TSURILOGUE administrator policy (tester is an admin tier).
  return profile?.subscriptionPlan === "tester" || configured.has(uid);
}

export async function requireAdmin(request: Request) {
  const requester = await verifyFirebaseIdToken(getBearerToken(request));
  const accessToken = await getServiceAccountAccessToken();
  const profile = await getFirestoreDocument(`users/${encodeURIComponent(requester.uid)}`, accessToken);
  if (!isAdminAccount(requester.uid, profile, configuredAdminIds())) {
    throw Object.assign(new Error("管理者のみ利用できます。"), { status: 403 });
  }
  return { requesterUid: requester.uid, accessToken };
}

// Optional extra restriction for analytics without changing existing grant permissions.
export async function requireGrowthAdmin(request: Request) {
  const auth = await requireAdmin(request);
  const restricted = new Set((process.env.GROWTH_ADMIN_UIDS ?? "").split(",").map(v => v.trim()).filter(Boolean));
  if (restricted.size && !restricted.has(auth.requesterUid)) {
    throw Object.assign(new Error("グロース分析の閲覧権限がありません。"), { status: 403 });
  }
  return auth;
}
