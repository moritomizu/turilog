import crypto from "node:crypto";
import { buildGrowthSnapshot, DAY, postProjection, type GrowthRow, type GrowthUser } from "../growthAnalytics";
import { COOLDOWN_DAYS, DESTINATIONS, eligibleSegment, MAX_BATCH, MEASUREMENT_DAYS, prefsFrom, progressMetric, SEGMENTS, type AudienceMember, type CampaignDraft, type InboxItem } from "../growthCampaigns";
import { configuredAdminIds } from "./adminAccess";
import { createFirestoreDocumentOnce, getFirestoreDocument, getServiceAccountAccessToken, patchFirestoreDocument, runFirestoreQuery } from "./firebaseRest";
import { getGrowthData } from "./growthData";

export const productionCampaigns = () => process.env.VERCEL_ENV === "production";
export const collections = () => {
  const suffix = productionCampaigns() ? "" : "Preview";
  return { prefs: "growthNoticePrefs" + suffix, owners: "growthNoticeDevices" + suffix, campaigns: "growthCampaigns" + suffix, deliveries: "growthDeliveries" + suffix, guard: "growthCampaignGuard" + suffix };
};
export const safeError = (message: string, status: number) => Object.assign(new Error(message), { status });
export const digest = (value: string) => crypto.createHash("sha256").update(value).digest("hex");
export const deliveryId = (campaignId: string, uid: string) => digest(campaignId + ":" + uid);
export function canSendLive(uid: string) {
  const explicit = process.env.GROWTH_CAMPAIGN_ADMIN_UIDS?.trim();
  const ids = new Set((explicit || `${process.env.ADMIN_UIDS ?? ""},${process.env.NEXT_PUBLIC_ADMIN_UIDS ?? ""}`).split(",").map(v => v.trim()).filter(Boolean));
  return productionCampaigns() && process.env.GROWTH_CAMPAIGNS_ENABLED === "true" && ids.has(uid);
}
export const fieldEquals = (fieldPath: string, value: string) => ({ fieldFilter: { field: { fieldPath }, op: "EQUAL", value: { stringValue: value } } });
async function rows(collectionId: string, accessToken: string, options: Record<string, unknown> = {}, max = 3000) {
  const result = await runFirestoreQuery({ from: [{ collectionId }], ...options, limit: max + 1 }, accessToken);
  if (result.length > max) throw safeError("集計上限を超えました。", 503);
  return result;
}
export function internalIds() {
  return new Set([...configuredAdminIds(), ...[`ADMIN_UIDS`, "GROWTH_ADMIN_UIDS", "GROWTH_CAMPAIGN_ADMIN_UIDS", "GROWTH_INTERNAL_UIDS"].flatMap(key => (process.env[key] ?? "").split(",").map(x => x.trim()).filter(Boolean))]);
}
async function loadContext(accessToken: string, fresh = false) {
  const c = collections();
  const [growth, profiles, prefs, owners, recent] = await Promise.all([
    getGrowthData(accessToken, fresh),
    rows("users", accessToken, { select: { fields: ["notificationEnabled", "fcmTokens"].map(fieldPath => ({ fieldPath })) } }),
    rows(c.prefs, accessToken),
    rows(c.owners, accessToken, { select: { fields: [{ fieldPath: "uid" }] } }),
    rows(c.deliveries, accessToken, {
      select: { fields: ["uid","test","createdAt"].map(fieldPath => ({ fieldPath })) },
      where: { fieldFilter: { field: { fieldPath: "createdAt" }, op: "GREATER_THAN_OR_EQUAL", value: { timestampValue: new Date(Date.now() - COOLDOWN_DAYS * DAY).toISOString() } } }
    }, 1000)
  ]);
  const now = Date.now();
  const { users } = buildGrowthSnapshot({ ...growth, days: 30, now, internalIds: internalIds(), includeInternal: true });
  const profileMap = new Map(profiles.map(r => [r.id, r.data]));
  const prefMap = new Map(prefs.map(r => [r.id, prefsFrom(r.data)]));
  const ownerMap = new Map(owners.map(r => [r.id, r.data.uid]));
  const cooldown = new Set(recent.filter(r => r.data.test === false).map(r => r.data.uid));
  const pushFor = (uid: string) => {
    const p = prefMap.get(uid);
    if (!p?.push || !p.token || ownerMap.get(digest(p.token)) !== uid) return null;
    if (productionCampaigns() && profileMap.get(uid)?.notificationEnabled !== true) return null;
    return p.token;
  };
  const general = users.filter(u => !u.internal && /^[A-Za-z0-9_-]{1,128}$/.test(u.uid));
  return { users, general, now, profileMap, prefMap, pushFor, cooldown, posts: growth.catches.map(postProjection) };
}
type Context = Awaited<ReturnType<typeof loadContext>>;
function audience(ctx: Context, draft: CampaignDraft, requesterUid: string) {
  if (draft.test) return { matched: 1, optedIn: 1, cooling: 0, available: 1, members: [{ uid: requesterUid, pushToken: draft.push ? ctx.pushFor(requesterUid) : null }] as AudienceMember[] };
  const matched = ctx.general.filter(u => eligibleSegment(u, draft.segment, ctx.now));
  const opted = matched.filter(u => ctx.prefMap.get(u.uid)?.inbox);
  const available = opted.filter(u => !ctx.cooldown.has(u.uid)).sort((a, b) => a.uid.localeCompare(b.uid));
  return { matched: matched.length, optedIn: opted.length, cooling: opted.length - available.length, available: available.length,
    members: available.slice(0, MAX_BATCH).map(u => ({ uid: u.uid, pushToken: draft.push ? ctx.pushFor(u.uid) : null })) };
}
function counts(selected: ReturnType<typeof audience>) {
  return { matched: selected.matched, optedIn: selected.optedIn, cooling: selected.cooling, available: selected.available, inbox: selected.members.length, push: selected.members.filter(m => m.pushToken).length };
}
function signature(payload: string) {
  const key = process.env.FIREBASE_PRIVATE_KEY;
  if (!key) throw new Error("Campaign signing config missing");
  return crypto.createHmac("sha256", key).update(payload).digest("hex");
}
function fingerprint(members: AudienceMember[]) {
  return digest(JSON.stringify(members.map(m => [m.uid, m.pushToken ? digest(m.pushToken) : null])));
}
export async function previewCampaign(accessToken: string, requesterUid: string, draft: CampaignDraft) {
  const ctx = await loadContext(accessToken, true);
  const selected = audience(ctx, draft, requesterUid);
  const payload = JSON.stringify({ id: crypto.randomUUID(), expire: Date.now() + 5 * 60_000, uid: requesterUid, env: collections().campaigns, draft, fingerprint: fingerprint(selected.members) });
  const ownPrefs = draft.test ? await getFirestoreDocument(`${collections().prefs}/${encodeURIComponent(requesterUid)}`, accessToken) : null;
  const ownDevice = deviceMetadata(ownPrefs);
  return { ...counts(selected), testDevice: draft.test && selected.members[0]?.pushToken && prefsFrom(ownPrefs).token === selected.members[0].pushToken && ownDevice ? { kind: ownDevice.kind, registeredAt: ownDevice.registeredAt } : null, challenge: Buffer.from(payload).toString("base64url") + "." + signature(payload), canSend: draft.test || canSendLive(requesterUid) };
}
function verifyChallenge(challenge: unknown, uid: string, draft: CampaignDraft) {
  if (typeof challenge !== "string" || challenge.length > 4000) throw safeError("配信前の確認をやり直してください。", 400);
  const [part, sig, extra] = challenge.split(".");
  if (extra || !part || !sig || !/^[a-f0-9]{64}$/.test(sig)) throw safeError("確認情報が無効です。", 400);
  const payload = Buffer.from(part, "base64url").toString();
  if (!crypto.timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(signature(payload), "hex"))) throw safeError("確認情報が無効です。", 400);
  const parsed = JSON.parse(payload);
  if (parsed.uid !== uid || parsed.env !== collections().campaigns || parsed.expire < Date.now() || JSON.stringify(parsed.draft) !== JSON.stringify(draft)) throw safeError("確認期限切れ、または内容が変わりました。", 409);
  return parsed as { id: string; fingerprint: string };
}
export async function campaignOverview(accessToken: string, requesterUid: string) {
  const c = collections();
  const ctx = await loadContext(accessToken);
  const history = await runFirestoreQuery({ from: [{ collectionId: c.campaigns }], orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }], limit: 15 }, accessToken);
  const items = await Promise.all(history.map(async campaign => {
    const d = campaign.data;
    // Preview history may be shared by other authorized admins; tests show only their own.
    if (d.test === true && d.owner !== requesterUid) return null;
    const records = await rows(c.deliveries, accessToken, { where: fieldEquals("campaignId", campaign.id) }, MAX_BATCH);
    const valid = records.map(r => r.data);
    const live = valid.filter(r => r.test === false);
    return { id: campaign.id, title: d.title, segment: d.segment, test: d.test === true, createdAt: d.createdAt, state: d.state,
      target: d.target, inbox: valid.length, pushAccepted: valid.filter(r => r.pushStatus === "accepted").length,
      pushFailed: valid.filter(r => r.pushStatus === "failed").length, pushUnknown: valid.filter(r => r.pushStatus === "pending").length,
      read: valid.filter(r => r.readAt).length, clicked: valid.filter(r => r.clickedAt).length, pushOpened: valid.filter(r => r.pushOpenedAt).length,
      posted: d.test === true ? null : progressMetric(live.map(r => ({ uid: String(r.uid), createdAt: String(r.createdAt) })), ctx.posts, ctx.now),
      matured: typeof d.createdAt === "string" && ctx.now - Date.parse(d.createdAt) >= MEASUREMENT_DAYS * DAY };
  }));
  return {
    preview: !productionCampaigns(), canSendLive: canSendLive(requesterUid), maxBatch: MAX_BATCH,
    profiles: ctx.general.length,
    legacyPush: ctx.general.filter(u => ctx.profileMap.get(u.uid)?.notificationEnabled === true && Array.isArray(ctx.profileMap.get(u.uid)?.fcmTokens) && (ctx.profileMap.get(u.uid)?.fcmTokens as unknown[]).some(t => typeof t === "string" && t)).length,
    inboxOpted: ctx.general.filter(u => ctx.prefMap.get(u.uid)?.inbox).length,
    pushOpted: ctx.general.filter(u => ctx.pushFor(u.uid)).length,
    segments: SEGMENTS.map(s => ({ id: s.id, ...counts(audience(ctx, { segment: s.id, title: "", body: "", destination: "/", push: true, test: false }, requesterUid)) })),
    history: items.filter(Boolean)
  };
}
async function pushMessage(token: string, title: string, body: string, id: string, accessToken: string, test: boolean) {
  const project = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!project) throw new Error("Missing project");
  const url = "/ja/notifications?item=" + id + "&from=push";
  const displayTitle = (test ? "【テスト】" : "") + title;
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(project)}/messages:send`, {
    method: "POST", signal: AbortSignal.timeout(7500), headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { token, notification: { title: displayTitle, body },
      webpush: { notification: { icon: "/icons/tsurilog-icon.png", badge: "/icons/tsurilog-icon.png" }, headers: { TTL: test ? "300" : "86400", Urgency: "high" } },
      data: { url, category: "growthMarketing", title: displayTitle, body } } })
  });
  if (!response.ok) throw Object.assign(new Error("FCM rejected"), { rejected: true });
}
export async function sendCampaign(accessToken: string, requesterUid: string, draft: CampaignDraft, challenge: unknown) {
  if (!draft.test && !canSendLive(requesterUid)) throw safeError("本配信は許可されていません。テスト送信をご利用ください。", 403);
  const { id, fingerprint: expected } = verifyChallenge(challenge, requesterUid, draft);
  const c = collections();
  if (await getFirestoreDocument(`${c.campaigns}/${id}`, accessToken)) throw safeError("この配信は処理済みです。履歴をご確認ください。", 409);
  const ctx = await loadContext(accessToken, true);
  const chosen = audience(ctx, draft, requesterUid);
  if (expected !== fingerprint(chosen.members)) throw safeError("対象者が変わりました。再度対象を確認してください。", 409);
  if (!chosen.members.length) throw safeError("対象者がいません。", 400);
  if (draft.test && draft.push && !chosen.members[0].pushToken) throw safeError("自分のマーケティング通知の端末登録を行ってください。", 400);
  // Obtain FCM credentials before the irreversible reservation. No retry on an uncertain send.
  const fcmAccessToken = chosen.members.some(m => m.pushToken) ? await getServiceAccountAccessToken("firebase.messaging") : "";
  const createdAt = new Date().toISOString();
  if (!draft.test) {
    const guardId = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    if (!await createFirestoreDocumentOnce(`${c.guard}/${guardId}`, { createdAt, campaignId: id }, accessToken)) throw safeError("本配信は1日1回までです。", 409);
  }
  if (!await createFirestoreDocumentOnce(`${c.campaigns}/${id}`, { ...draft, owner: requesterUid, createdAt, state: "processing", target: chosen.members.length }, accessToken))
    throw safeError("この配信は処理済みです。", 409);
  let skipped = 0, saved = 0, pushAccepted = 0, pushFailed = 0, incomplete = false;
  const handle = async (member: AudienceMember) => {
    // Recheck consent, owner and global push setting immediately before writing/sending.
    const [prefDoc, profile] = await Promise.all([getFirestoreDocument(`${c.prefs}/${encodeURIComponent(member.uid)}`, accessToken), getFirestoreDocument(`users/${encodeURIComponent(member.uid)}`, accessToken)]);
    const pref = prefsFrom(prefDoc);
    if (!profile || (!draft.test && (!pref.inbox || profile.subscriptionPlan === "tester" || internalIds().has(member.uid)))) { skipped++; return; }
    const token = member.pushToken && pref.push && pref.token === member.pushToken && (!productionCampaigns() || profile.notificationEnabled === true) ? member.pushToken : null;
    const owner = token ? await getFirestoreDocument(`${c.owners}/${digest(token)}`, accessToken) : null;
    const finalToken = owner?.uid === member.uid ? token : null;
    const key = deliveryId(id, member.uid);
    const path = `${c.deliveries}/${key}`;
    if (!await createFirestoreDocumentOnce(path, { uid: member.uid, campaignId: id, createdAt, title: draft.title, body: draft.body, destination: draft.destination,
      test: draft.test, readAt: null, clickedAt: null, pushOpenedAt: null, pushStatus: finalToken ? "pending" : "notRequested" }, accessToken)) return;
    saved++;
    if (finalToken) {
      // A failure to update the ledger leaves 'pending' rather than falsely reporting delivered.
      let status = "accepted";
      try { await pushMessage(finalToken, draft.title, draft.body, key, fcmAccessToken, draft.test); pushAccepted++; }
      catch (error) { status = (error as { rejected?: boolean })?.rejected === true ? "failed" : "pending"; pushFailed++; }
      await patchFirestoreDocument(path, { pushStatus: status }, accessToken);
    }
  };
  const deadline = Date.now() + 35_000;
  for (let at = 0; at < chosen.members.length; at += 5) {
    if (Date.now() > deadline) { incomplete = true; break; }
    const result = await Promise.allSettled(chosen.members.slice(at, at + 5).map(handle));
    if (result.some(r => r.status === "rejected")) incomplete = true;
  }
  await patchFirestoreDocument(`${c.campaigns}/${id}`, { state: incomplete ? "partial" : "completed", finishedAt: new Date().toISOString(), skipped }, accessToken);
  return { id, target: chosen.members.length, inbox: saved, pushAccepted, pushFailed, skipped, incomplete };
}
export function inboxProjection(row: GrowthRow): InboxItem | null {
  const d = row.data;
  if (typeof d.title !== "string" || typeof d.body !== "string" || typeof d.createdAt !== "string" || !DESTINATIONS.some(t => t.path === d.destination)) return null;
  return { id: row.id, title: d.title, body: d.body, destination: String(d.destination), createdAt: d.createdAt, readAt: typeof d.readAt === "string" ? d.readAt : null,
    clickedAt: typeof d.clickedAt === "string" ? d.clickedAt : null, pushOpenedAt: typeof d.pushOpenedAt === "string" ? d.pushOpenedAt : null, test: d.test === true };
}
export async function userPushSetup(uid: string, accessToken: string, summary = false) {
  const c = collections();
  const [prefDoc, profile] = await Promise.all([
    getFirestoreDocument(`${c.prefs}/${encodeURIComponent(uid)}`, accessToken),
    getFirestoreDocument(`users/${encodeURIComponent(uid)}`, accessToken)
  ]);
  const prefs = prefsFrom(prefDoc);
  const owner = prefs.token ? await getFirestoreDocument(`${c.owners}/${digest(prefs.token)}`, accessToken) : null;
  const push = prefs.push && owner?.uid === uid;
  return { inbox: prefs.inbox, push, legacyEnabled: profile?.notificationEnabled === true, preview: !productionCampaigns(),
    registeredDevice: !summary && push ? deviceMetadata(prefDoc) : null };
}
export async function userInbox(uid: string, accessToken: string, summary = false) {
  const c = collections();
  const [result, setup] = await Promise.all([
    rows(c.deliveries, accessToken, { where: fieldEquals("uid", uid) }, 500),
    userPushSetup(uid, accessToken, summary)
  ]);
  const items = result.map(inboxProjection).filter((r): r is InboxItem => r !== null).sort((a,b) => b.createdAt.localeCompare(a.createdAt));
  return { unread: items.filter(r => !r.readAt).length, items: summary ? [] : items, ...setup };
}
const DEVICE_KINDS = ["iosPwa", "iosBrowser", "androidPwa", "androidBrowser", "desktopPwa", "browser"] as const;
function deviceMetadata(data: Record<string, unknown> | null) {
  const kind = DEVICE_KINDS.find(k => k === data?.deviceKind);
  return kind && typeof data?.subscriptionHash === "string" && /^[a-f0-9]{64}$/.test(data.subscriptionHash)
    ? { kind, subscriptionHash: data.subscriptionHash, registeredAt: typeof data.deviceRegisteredAt === "string" ? data.deviceRegisteredAt : null } : null;
}
export async function updatePrefs(uid: string, input: Record<string, unknown>, accessToken: string) {
  const c = collections();
  const path = `${c.prefs}/${encodeURIComponent(uid)}`;
  const updatedAt = new Date().toISOString();
  if (input.action === "inboxPreference" && typeof input.enabled === "boolean") {
    await patchFirestoreDocument(path, input.enabled ? { inbox: true, updatedAt } : { inbox: false, push: false, token: null, deviceKind: null, subscriptionHash: null, deviceRegisteredAt: null, updatedAt }, accessToken);
  } else if (input.action === "disablePush") {
    const current = await getFirestoreDocument(path, accessToken);
    if (current?.push === true || typeof current?.token === "string") await patchFirestoreDocument(path, { push: false, token: null, deviceKind: null, subscriptionHash: null, deviceRegisteredAt: null, updatedAt }, accessToken);
  } else if (input.action === "registerPush" && typeof input.token === "string" && /^[A-Za-z0-9_.:\-]{20,4096}$/.test(input.token)) {
    const profile = await getFirestoreDocument(`users/${encodeURIComponent(uid)}`, accessToken);
    if (!profile || (productionCampaigns() && profile.notificationEnabled !== true)) throw safeError("先に通常のプッシュ通知を有効にしてください。", 400);
    const prefs = prefsFrom(await getFirestoreDocument(path, accessToken));
    const kind = DEVICE_KINDS.find(k => k === input.deviceKind);
    const subscriptionHash = typeof input.subscriptionHash === "string" && /^[a-f0-9]{64}$/.test(input.subscriptionHash) ? input.subscriptionHash : null;
    // Explicit one-click "notification + tips" consent from the welcome screen.
    // Never infer marketing consent from OS permission or normal Push enablement.
    const explicitConsent = input.consentInbox === true && !!kind && !!subscriptionHash;
    if (!prefs.inbox && !explicitConsent) throw safeError("まずアプリ内の利用ヒントを有効にしてください。", 400);
    // One currently opted-in device per account; last registration owns the token.
    await patchFirestoreDocument(`${c.owners}/${digest(input.token)}`, { uid, updatedAt }, accessToken);
    await patchFirestoreDocument(path, { ...(explicitConsent ? { inbox: true, inboxConsentAt: updatedAt } : {}), push: true, token: input.token, deviceKind: kind ?? null, subscriptionHash, deviceRegisteredAt: updatedAt, updatedAt }, accessToken);
  } else throw safeError("設定内容が正しくありません。", 400);
}
export async function markItem(uid: string, id: string, action: string, accessToken: string) {
  const path = `${collections().deliveries}/${id}`;
  const data = await getFirestoreDocument(path, accessToken);
  if (!data || data.uid !== uid) throw safeError("通知が見つかりません。", 404);
  const at = new Date().toISOString();
  const updates: Record<string, unknown> = {};
  if (!data.readAt) updates.readAt = at;
  if (action === "click" && !data.clickedAt) updates.clickedAt = at;
  if (action === "pushOpen" && (data.pushStatus === "accepted" || data.pushStatus === "pending") && !data.pushOpenedAt) updates.pushOpenedAt = at;
  if (Object.keys(updates).length) await patchFirestoreDocument(path, updates, accessToken);
  return { ok: true };
}
