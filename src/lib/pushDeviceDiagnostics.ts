"use client";

export type DeviceKind = "iosPwa" | "iosBrowser" | "androidPwa" | "androidBrowser" | "desktopPwa" | "browser";
export type LocalPushState = { kind: DeviceKind; permission: NotificationPermission | "unsupported"; active: boolean; subscriptionHash: string | null; checked: boolean };
export type PushReceipt = { at: string; status: "shown" | "displayFailed" };
export const DEVICE_LABELS: Record<DeviceKind, string> = {
  iosPwa: "iPhone/iPad ホーム画面PWA", iosBrowser: "iPhone/iPad ブラウザ",
  androidPwa: "Android ホーム画面PWA", androidBrowser: "Android ブラウザ",
  desktopPwa: "PC PWA", browser: "PC/その他のブラウザ"
};
export function detectDeviceKind(): DeviceKind {
  const ua = navigator.userAgent;
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) return standalone ? "iosPwa" : "iosBrowser";
  if (/Android/i.test(ua)) return standalone ? "androidPwa" : "androidBrowser";
  return standalone ? "desktopPwa" : "browser";
}
export async function inspectLocalPush(): Promise<LocalPushState> {
  const permission = typeof Notification === "undefined" ? "unsupported" : Notification.permission;
  const state: LocalPushState = { kind: detectDeviceKind(), permission, active: false, subscriptionHash: null, checked: false };
  if (!("serviceWorker" in navigator)) return { ...state, checked: true };
  try {
    const registration = await navigator.serviceWorker.getRegistration("/firebase-messaging-sw.js");
    state.active = registration?.active?.state === "activated";
    const subscription = await registration?.pushManager?.getSubscription();
    if (subscription) {
      const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(subscription.endpoint));
      state.subscriptionHash = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
    }
    state.checked = true;
  } catch { /* remain explicitly unverified */ }
  return state;
}
export async function getLocalPushReceipt(): Promise<PushReceipt | null> {
  try {
    const cache = await caches.open("tsurilogue-growth-push-diagnostic-v1");
    const response = await cache.match(new URL("/__tsurilogue-local-push-diagnostic", window.location.origin));
    if (!response) return null;
    const record = await response.json();
    return typeof record?.at === "string" && ["shown", "displayFailed"].includes(record?.status) ? record : null;
  } catch { return null; }
}
export async function localPushDisplayTest() {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") throw new Error("この端末の通知許可を先に有効にしてください。");
  const registration = await navigator.serviceWorker.getRegistration("/firebase-messaging-sw.js");
  if (registration?.active?.state !== "activated") throw new Error("受信処理が起動していません。端末を再登録してください。");
  await registration.showNotification("TSURILOGUE 端末表示テスト", {
    body: "この端末で通知表示をテストしています（Firebase経由ではありません）。",
    icon: "/icons/tsurilog-icon.png",
    data: { url: "/ja/notifications" }
  });
}
