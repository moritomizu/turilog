import { authDate, POST_FIELDS, USER_FIELDS, type AccountDates, type GrowthRow } from "../growthAnalytics";
import { getServiceAccountAccessToken, runFirestoreQuery } from "./firebaseRest";

const USER_LIMIT = 3000;
const CATCH_LIMIT = 15000;
const CACHE_MS = 60_000;
type GrowthData = { users: GrowthRow[]; catches: GrowthRow[]; dates: Map<string, AccountDates>; authAvailable: boolean; loadedAt: number; };
let cached: GrowthData | null = null;
let inflight: Promise<GrowthData> | null = null;

async function projectedCollection(collectionId: string, fields: string[], limit: number, accessToken: string) {
  const rows = await runFirestoreQuery({
    from: [{ collectionId }],
    select: { fields: fields.map(fieldPath => ({ fieldPath })) },
    limit: limit + 1
  }, accessToken);
  if (rows.length > limit) {
    throw Object.assign(new Error("集計上限に達しました。集計方式の拡張が必要です。"), { status: 503 });
  }
  return rows;
}

export async function getGrowthData(accessToken: string, fresh = false) {
  // Authorization MUST be checked by the caller even on cache hits. No raw photos,
  // coordinates, tokens, private notes or catch-research data enter this cache.
  if (!fresh && cached && Date.now() - cached.loadedAt < CACHE_MS) return cached;
  if (fresh && inflight) await inflight;
  if (inflight) return inflight;
  inflight = (async () => {
    const [users, catches] = await Promise.all([
      projectedCollection("users", USER_FIELDS, USER_LIMIT, accessToken),
      projectedCollection("catches", POST_FIELDS, CATCH_LIMIT, accessToken)
    ]);
    let dates = new Map<string, AccountDates>();
    let authAvailable = true;
    try {
      dates = await getAccountDates(users.map(u => u.id));
    } catch {
      // Auth IAM may be narrower than Firestore IAM. Do not use legacy createdAt:
      // it was overwritten on login. Use explicitly recorded auth metadata or unknown.
      authAvailable = false;
    }
    const result = { users, catches, dates, authAvailable, loadedAt: Date.now() };
    cached = result;
    return result;
  })();
  try { return await inflight; } finally { inflight = null; }
}

async function getAccountDates(uids: string[]) {
  const dates = new Map<string, AccountDates>();
  if (!uids.length) return dates;
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error("Auth project missing");
  const accessToken = await getServiceAccountAccessToken("identitytoolkit");
  const url = new URL(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:lookup`);
  // Ask for only dates and IDs, never password hashes, providers or contact details.
  url.searchParams.set("fields", "users(localId,createdAt,lastLoginAt)");
  const batches: string[][] = [];
  for (let i = 0; i < uids.length; i += 100) batches.push(uids.slice(i, i + 100));
  for (let i = 0; i < batches.length; i += 4) {
    await Promise.all(batches.slice(i, i + 4).map(async localId => {
      const response = await fetch(url, {
        method: "POST", cache: "no-store", signal: AbortSignal.timeout(8000),
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ localId })
      });
      if (!response.ok) throw new Error("Auth date lookup failed");
      const payload = await response.json() as { users?: Array<{ localId?: string; createdAt?: string; lastLoginAt?: string }> };
      const requested = new Set(localId);
      for (const u of payload.users ?? []) {
        if (u.localId && requested.has(u.localId)) dates.set(u.localId, {
          registeredAt: authDate(u.createdAt), lastLoginAt: authDate(u.lastLoginAt)
        });
      }
    }));
  }
  return dates;
}

export async function getUserFeatureCounts(uid: string, accessToken: string) {
  const count = async (collectionId: string, field: string, activeMembership: boolean) => {
    try {
      const rows = await runFirestoreQuery({
        from: [{ collectionId }],
        select: { fields: [{ fieldPath: activeMembership ? "status" : field }] },
        where: { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: uid } } },
        limit: 1001
      }, accessToken);
      if (rows.length > 1000) return null;
      return activeMembership ? rows.filter(r => r.data.status === "active").length : rows.length;
    } catch { return null; }
  };
  const [groups, tournaments, aiReports, groupsCreated, tournamentsCreated] = await Promise.all([
    count("groupMembers", "userId", true), count("tournamentParticipants", "userId", true),
    count("aiReports", "userId", false), count("groups", "ownerId", false), count("tournaments", "ownerId", false)
  ]);
  return { groups, tournaments, aiReports, groupsCreated, tournamentsCreated };
}
