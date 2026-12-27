"use client";
import { getFirebaseAuth } from "./firebase";
import type { DeviceKind } from "./pushDeviceDiagnostics";
import type { InboxItem } from "./growthCampaigns";
export type InboxState = { unread: number; items: InboxItem[]; inbox: boolean; push: boolean; legacyEnabled: boolean; preview: boolean; registeredDevice?: { kind: DeviceKind; subscriptionHash: string; registeredAt: string | null } | null };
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
export const getInbox = (summary = false) => growthRequest<InboxState>("/api/growth-inbox" + (summary ? "?summary=1" : ""));
export const updateInbox = (body: unknown) => growthRequest<InboxState>("/api/growth-inbox", body);
export async function markInbox(id: string, action: "read" | "click" | "pushOpen") {
  await growthRequest("/api/growth-inbox", { action, id });
  if (typeof window !== "undefined") window.dispatchEvent(new Event("growth-inbox-changed"));
}
