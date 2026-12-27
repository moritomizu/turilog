"use client";
import { getFirebaseAuth } from "./firebase";
import { inspectLocalPush, type DeviceKind } from "./pushDeviceDiagnostics";
import { requestPushToken, enablePushNotifications } from "./notificationSettings";
import type { InboxItem } from "./growthCampaigns";
export type PushSetupState = { inbox: boolean; push: boolean; legacyEnabled: boolean; preview: boolean; registeredDevice?: { kind: DeviceKind; subscriptionHash: string; registeredAt: string | null } | null };
export type InboxState = PushSetupState & { unread: number; items: InboxItem[] };
export async function growthRequest<T>(url: string, body?: unknown): Promise<T> {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("ログインしてください。");
  const token = await user.getIdToken();
  // Don't send the old account's token after an account switch.
  if (getFirebaseAuth().currentUser?.uid !== user.uid) throw new Error("アカウントが変わりました。");
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), body === undefined ? 20000 : 65000);
  try {
  const response = await fetch(url, { method: body === undefined ? "GET" : "POST", cache: "no-store", signal: controller.signal,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "処理に失敗しました。");
  return data as T;
  } finally { window.clearTimeout(timeout); }
}
export const getPushSetup = () => growthRequest<PushSetupState>("/api/growth-inbox?setup=1");
// Invoke this directly from the user's click. In particular do not await network/profile
// checks before requestPushToken, because iOS requires a user gesture for permission.
export async function activateGrowthPushDevice(uid: string, preview: boolean, consentInbox: boolean) {
  if (getFirebaseAuth().currentUser?.uid !== uid) throw new Error("アカウントが変わりました。");
  const token = preview ? await requestPushToken() : await enablePushNotifications(uid);
  const local = await inspectLocalPush();
  if (getFirebaseAuth().currentUser?.uid !== uid) throw new Error("アカウントが変わりました。");
  if (!local.subscriptionHash) throw new Error("この端末の通知購読を確認できませんでした。PWAを開き直して再登録してください。");
  const result = await growthRequest<PushSetupState>("/api/growth-inbox", {
    action: "registerPush", token, deviceKind: local.kind, subscriptionHash: local.subscriptionHash, consentInbox, setupOnly: true
  });
  if (!result.push || !result.inbox || result.registeredDevice?.subscriptionHash !== local.subscriptionHash)
    throw new Error("この端末の通知登録を確認できませんでした。設定画面から再度お試しください。");
  window.dispatchEvent(new Event("growth-inbox-changed"));
  return result;
}
export const getInbox = (summary = false) => growthRequest<InboxState>("/api/growth-inbox" + (summary ? "?summary=1" : ""));
export const updateInbox = (body: unknown) => growthRequest<InboxState>("/api/growth-inbox", body);
export async function markInbox(id: string, action: "read" | "click" | "pushOpen") {
  await growthRequest("/api/growth-inbox", { action, id });
  if (typeof window !== "undefined") window.dispatchEvent(new Event("growth-inbox-changed"));
}
