"use client";
import Link from "next/link";
import { onAuthStateChanged } from "firebase/auth";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getFirebaseAuth, isFirebaseConfigured } from "@/lib/firebase";
import { activateGrowthPushDevice, getPushSetup, type PushSetupState } from "@/lib/growthInboxClient";
import { getLocaleFromPathname, localizePath, stripLocaleFromPathname } from "@/lib/i18n";
import { inspectLocalPush } from "@/lib/pushDeviceDiagnostics";
import { getUserProfile, shouldShowOnboarding } from "@/lib/userProfiles";
import { isPushWelcomeRoute, shouldOfferPushWelcome } from "@/lib/pwaPushWelcomeRules";

type Offer = { uid: string; setup: PushSetupState; manualPreview: boolean };
const dismissKey = (uid: string) => `tsurilogue:pwa-push-welcome:v1:dismissed:${uid}`;
function isDismissed(uid: string) {
  try { return localStorage.getItem(dismissKey(uid)) === "1"; } catch { return false; }
}
export default function PwaPushWelcome() {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const en = locale === "en";
  const eligible = isPushWelcomeRoute(stripLocaleFromPathname(pathname));
  const [uid, setUid] = useState<string | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const processed = useRef(new Set<string>());
  const activeUid = useRef<string | null>(null);
  useEffect(() => {
    if (!isFirebaseConfigured) return;
    return onAuthStateChanged(getFirebaseAuth(), user => {
      const next = user?.uid ?? null;
      if (activeUid.current !== next) {
        if (activeUid.current) processed.current.delete(activeUid.current);
        activeUid.current = next;
        setOffer(null); setError(""); setDone(false); setBusy(false);
      }
      setUid(next);
    });
  }, []);
  useEffect(() => {
    if (!uid || !eligible || processed.current.has(uid)) return;
    if (isDismissed(uid)) { processed.current.add(uid); return; }
    let active = true;
    async function check(currentUid: string) {
      try {
        // After first login the app may still be doing its profile questionnaire.
        // Wait until the first normal app page, without ever blocking sign-in/onboarding.
        const profile = await getUserProfile(currentUid);
        if (!active || activeUid.current !== currentUid || shouldShowOnboarding(profile)) return;
        const local = await inspectLocalPush();
        if (!active || activeUid.current !== currentUid) return;
        if (!["default", "granted"].includes(local.permission)) { processed.current.add(currentUid); return; }
        const setup = await getPushSetup();
        if (!active || activeUid.current !== currentUid) return;
        processed.current.add(currentUid);
        if (shouldOfferPushWelcome({
          installed: true, profileReady: true, dismissed: isDismissed(currentUid), permission: local.permission,
          push: setup.push, inbox: setup.inbox, subscriptionMatches: !!local.subscriptionHash && local.subscriptionHash === setup.registeredDevice?.subscriptionHash,
          legacyEnabled: setup.legacyEnabled, preview: setup.preview
        })) setOffer({ uid: currentUid, setup, manualPreview: false });
      } catch { /* If the backend is unavailable, app access remains unaffected. */ }
    }
    void check(uid);
    return () => { active = false; };
  }, [uid, eligible, pathname]);
  // Existing preview testers may already be registered, so expose an explicit
  // repeatable UI preview without resetting their device or opt-in status.
  useEffect(() => {
    const show = async () => {
      const current = activeUid.current;
      if (!current) return;
      try {
        const setup = await getPushSetup();
        if (!setup.preview || activeUid.current !== current) return;
        setError(""); setDone(false); setOffer({ uid: current, setup, manualPreview: true });
      } catch { /* The existing notification settings remain available. */ }
    };
    window.addEventListener("growth-push-welcome-preview", show);
    return () => window.removeEventListener("growth-push-welcome-preview", show);
  }, []);
  if (!offer || offer.uid !== uid || (!eligible && !offer.manualPreview)) return null;
  function close() {
    if (!offer) return;
    if (!offer.manualPreview && !done) {
      try { localStorage.setItem(dismissKey(offer.uid), "1"); } catch { /* in-memory processed gate still prevents repeats */ }
    }
    setOffer(null); setError(""); setDone(false);
  }
  async function enable() {
    if (!offer || busy) return;
    const current = offer;
    setBusy(true); setError("");
    try {
      // Explicit user tap: permission -> FCM token -> in-app opt-in and registered
      // device in one flow. No secondary registration step and no automatic send.
      await activateGrowthPushDevice(current.uid, current.setup.preview, true);
      if (activeUid.current !== current.uid) return;
      setDone(true);
    } catch (e) {
      if (activeUid.current === current.uid) setError(e instanceof Error ? e.message : en ? "Setup could not finish. Try again in settings." : "登録を完了できませんでした。通知設定から再度お試しください。");
    } finally { if (activeUid.current === current.uid) setBusy(false); }
  }
  return <aside aria-labelledby="pwa-push-welcome-heading" className="fixed inset-x-0 bottom-0 z-[60] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
    <div className="mx-auto max-w-md rounded-2xl border border-teal-200 bg-white p-5 shadow-[0_8px_40px_rgba(15,118,110,0.23)]">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-foam text-water">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="pwa-push-welcome-heading" className="text-lg font-black leading-6 text-ink">{done ? (en ? "Notifications enabled" : "通知の設定が完了しました！") : (en ? "Make the most of TSURILOGUE" : "釣りローグを、もっと便利に。")}</h2>
          <p className="mt-1 text-sm leading-6 text-slate-700">{done ? (en ? "This device is ready to receive tips." : "この端末で通知や利用ヒントを受け取れます。") : (en ? "Get tournament and group updates, plus fishing log tips and new feature announcements on this device." : "大会やグループのお知らせ、釣果記録のヒントや新機能の案内をこの端末にお届けします。")}</p>
        </div>
        <button type="button" disabled={busy} onClick={close} aria-label={en ? "Close" : "閉じる"} className="shrink-0 rounded-full px-2 py-1 text-2xl leading-none text-slate-400 disabled:opacity-40">×</button>
      </div>
      {offer.setup.preview && <p className="mt-2 text-xs font-bold text-amber-700">{en ? "Preview: only test notifications, no production settings changed." : "プレビュー：テスト用の通知設定のみ有効になります。"}</p>}
      {error && <p role="alert" className="mt-3 rounded bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {done ? <button type="button" onClick={close} className="tap-target mt-4 w-full rounded-lg bg-water px-4 py-3 font-black text-white">{en ? "Continue" : "釣りローグを使う"}</button> : <>
        <button type="button" disabled={busy} onClick={() => void enable()} className="tap-target mt-4 w-full rounded-lg bg-water px-4 py-3 font-black text-white disabled:opacity-50">
          {busy ? (en ? "Setting up…" : "通知設定中…") : (en ? "Allow notifications and tips" : "通知を許可して利用ヒントを受け取る")}
        </button>
        <button type="button" disabled={busy} onClick={close} className="tap-target mt-2 w-full rounded-lg border border-teal-100 px-4 py-2 text-sm font-bold text-slate-600 disabled:opacity-40">{en ? "Not now" : "今はしない"}</button>
        <p className="mt-2 text-center text-xs leading-5 text-slate-500">{en ? "Optional. Change preferences at any time." : "通知は任意です。いつでも受信設定を変更できます。"} {!busy && <Link onClick={close} href={localizePath("/settings/notifications", locale)} className="font-bold text-water underline">{en ? "Settings" : "通知設定"}</Link>}</p>
      </>}
    </div>
  </aside>;
}
