"use client";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AuthGate } from "@/components/AuthGate";
import { canPreviewPushWelcome, isInstalledPwa } from "@/lib/pwaPushWelcomeRules";
import { PageHeader } from "@/components/PageHeader";
import { activateGrowthPushDevice, getInbox, markInbox, updateInbox, type InboxState } from "@/lib/growthInboxClient";
import { getLocaleFromPathname, localizePath } from "@/lib/i18n";
import { DESTINATIONS, validDeliveryId } from "@/lib/growthCampaigns";
import { DEVICE_LABELS, inspectLocalPush, getLocalPushReceipt, localPushDisplayTest, type LocalPushState, type PushReceipt } from "@/lib/pushDeviceDiagnostics";

const PushWelcomeCard = dynamic(() => import("@/components/PwaPushWelcome").then(mod => mod.PushWelcomeCard), { ssr: false });

export default function NotificationsPage() {
  return <AuthGate skipOnboardingCheck>{user => <Inbox key={user.uid} uid={user.uid} />}</AuthGate>;
}
function Inbox({ uid }: { uid: string }) {
  const locale = getLocaleFromPathname(usePathname());
  const en = locale === "en";
  const router = useRouter();
  const [data, setData] = useState<InboxState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [opened, setOpened] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [device, setDevice] = useState<LocalPushState | null>(null);
  const [receipt, setReceipt] = useState<PushReceipt | null>(null);
  const [diagMessage, setDiagMessage] = useState("");
  const [welcomePreview, setWelcomePreview] = useState<{ registrationAllowed: boolean } | null>(null);
  const handled = useRef(false);
  async function refresh() {
    try { setData(await getInbox()); setError(""); }
    catch (e) { setError((e as Error).message); }
    finally { setReady(true); }
  }
  useEffect(() => { void refresh(); }, [uid]);
  async function refreshDevice() {
    const [next, received] = await Promise.all([inspectLocalPush(), getLocalPushReceipt()]);
    setDevice(next); setReceipt(received);
  }
  useEffect(() => {
    const refresh = () => { void refreshDevice(); };
    const message = (event: MessageEvent) => { if (event.data?.type === "TSURILOGUE_GROWTH_PUSH_DIAGNOSTIC") refresh(); };
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visible);
    navigator.serviceWorker?.addEventListener("message", message);
    return () => { window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", visible); navigator.serviceWorker?.removeEventListener("message", message); };
  }, [uid]);
  async function testDeviceDisplay() {
    setDiagMessage(""); setBusy(true);
    try {
      await localPushDisplayTest();
      setDiagMessage(en ? "Display request completed; check your phone's Notification Center." : "端末への表示要求が完了しました。通知センターに実際に表示されたかご確認ください。");
    } catch (e) { setDiagMessage((e as Error).message); }
    finally { setBusy(false); void refreshDevice(); }
  }

  useEffect(() => {
    if (!data || handled.current) return;
    handled.current = true;
    const query = new URLSearchParams(window.location.search);
    const id = query.get("item");
    if (!validDeliveryId(id) || !data.items.some(item => item.id === id)) return;
    setOpened(id);
    if (query.get("from") === "push") {
      void markInbox(id, "pushOpen").then(refresh).catch(() => undefined);
    }
    // Remove the delivery identifier from the address bar, not from the notification.
    window.history.replaceState(null, "", window.location.pathname);
  }, [data]);
  async function change(action: "inboxPreference" | "registerPush" | "disablePush", enabled?: boolean) {
    setBusy(true); setError("");
    try {
      if (action === "registerPush") {
        if (!data) return;
        // One shared registration flow for the settings screen and welcome UI.
        const updated = await activateGrowthPushDevice(uid, data.preview, true);
        setData(current => current ? { ...current, ...updated } : current);
      } else {
        setData(await updateInbox({ action, enabled }));
      }
      window.dispatchEvent(new Event("growth-inbox-changed"));
      void refreshDevice();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function read(id: string, destination?: string) {
    setBusy(true);
    try {
      await markInbox(id, destination ? "click" : "read");
      if (destination) router.push(localizePath(destination, locale));
      else await refresh();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  const matchesDevice = !!(data?.registeredDevice && device?.subscriptionHash && data.registeredDevice.subscriptionHash === device.subscriptionHash);
  const deviceText = device?.permission === "granted" ? (en ? "Allowed" : "許可済み") : device?.permission === "denied" ? (en ? "Blocked" : "ブロック") : device?.permission === "unsupported" ? (en ? "Unsupported" : "非対応") : (en ? "Not yet allowed" : "未許可");
  return <>
    <PageHeader title={en ? "Notifications" : "お知らせ"} actionHref="/settings/notifications" actionLabel={en ? "Settings" : "通知設定"} />
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-5">
      <section className="rounded border border-teal-100 bg-white p-5 shadow-soft">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-black text-ink">{en ? "Messages from TSURILOGUE" : "TSURILOGUEからのお知らせ"}</h1>
          {data && <span className="shrink-0 rounded-full bg-foam px-3 py-1 text-xs font-black text-water">{data.unread}{en ? " unread" : "件 未読"}</span>}
        </div>
        <p className="mt-2 text-sm leading-6 text-slate-600">{en ? "Receive useful tips for logging and enjoying your catches. You choose whether to receive them." : "釣果記録のヒントや便利な機能をご案内します。受け取るかどうかはいつでも変更できます。"}</p>
        {data && canPreviewPushWelcome(data.preview) && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-bold text-amber-800">{en ? "Preview environment • test notifications only" : "プレビュー環境・テスト通知のみ"}</p>
          <h2 className="mt-2 font-black text-ink">{en ? "First-login notification setup" : "初回ログイン時の通知案内"}</h2>
          <p className="mt-1 text-xs leading-5 text-slate-700">{en ? "Review the welcome screen even if this device is already registered. From a browser, you can review the layout without changing settings." : "登録済みの端末でも初回案内を確認できます。通常のブラウザでも設定を変えずに画面を確認できます。"}</p>
          <button type="button" disabled={busy} onClick={() => setWelcomePreview({ registrationAllowed: isInstalledPwa() })} className="tap-target mt-3 w-full rounded-lg bg-water px-4 py-3 text-sm font-black text-white disabled:opacity-40">{en ? "Preview first-login prompt" : "初回ログイン案内をプレビュー"}</button>
        </div>}
      </section>
      {error && <p role="alert" className="rounded bg-rose-50 p-3 text-sm font-bold text-rose-800">{error}</p>}
      {!ready && <p className="p-4 text-sm text-slate-500">{en ? "Loading…" : "読み込み中…"}</p>}
      {data && <>
        <section className="rounded border border-teal-100 bg-white p-4 shadow-soft">
          <h2 className="font-black">{en ? "Message preferences" : "利用ヒントの受信設定"}</h2>
          <label className="mt-4 flex items-start justify-between gap-4">
            <span><span className="block text-sm font-bold">{en ? "In-app messages" : "アプリ内で利用ヒントを受け取る"}</span><span className="mt-1 block text-xs text-slate-500">{en ? "Independent of tournament and group notifications." : "大会・グループ等の重要通知とは別の設定です。"}</span></span>
            <input className="h-5 w-5 shrink-0 accent-teal-700" type="checkbox" checked={data.inbox} disabled={busy} onChange={e => void change("inboxPreference", e.target.checked)} />
          </label>
          <div className="mt-4 border-t border-slate-100 pt-4">
            <p className="text-sm font-bold">{en ? "Push notifications for tips" : "プッシュ通知で利用ヒントを受け取る"}</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">{en ? "Optional. The most recently registered device receives tips." : "希望する場合のみ、最後に登録した端末へ通知します。"}</p>
            {!data.preview && !data.legacyEnabled && <p className="mt-2 text-xs text-slate-500">{en ? "The button also enables normal notifications on this device." : "下のボタンで通常の通知と利用ヒントをまとめて有効にできます。"}</p>}
            <div className="mt-3 rounded border border-teal-100 bg-foam p-3 text-sm leading-6">
              <p className="font-black">{en ? "Push device check" : "この端末の通知診断"}</p>
              {device && <dl className="mt-1 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-2 text-xs">
                <dt>{en ? "Current device" : "現在の端末"}</dt><dd className="font-bold">{DEVICE_LABELS[device.kind]}</dd>
                <dt>{en ? "OS/browser permission" : "通知許可"}</dt><dd className="font-bold">{deviceText}</dd>
                <dt>{en ? "Push worker" : "通知の受信処理"}</dt><dd className="font-bold">{device.active ? (en ? "Active" : "起動済み") : (en ? "Not active" : "未起動")}</dd>
                <dt>{en ? "Push subscription" : "端末の購読"}</dt><dd className="font-bold">{device.subscriptionHash ? (en ? "Present" : "あり") : device.checked ? (en ? "None" : "なし") : (en ? "Unverified" : "確認できません")}</dd>
                <dt>{en ? "Registered target" : "現在の登録先"}</dt><dd className="font-bold">{data.registeredDevice ? DEVICE_LABELS[data.registeredDevice.kind] : data.push ? (en ? "Unknown; re-register" : "未確認（再登録が必要）") : (en ? "Not registered" : "未登録")}</dd>
                <dt>{en ? "Matches this device" : "登録先とこの端末"}</dt><dd className={matchesDevice ? "font-black text-emerald-700" : "font-black text-amber-800"}>{matchesDevice ? (en ? "Match" : "一致") : (en ? "Not confirmed" : "未一致・未確認")}</dd>
                <dt>{en ? "Last registered" : "最終登録日時"}</dt><dd>{data.registeredDevice?.registeredAt ? new Date(data.registeredDevice.registeredAt).toLocaleString(locale === "en" ? "en-US" : "ja-JP", { timeZone: "Asia/Tokyo" }) : "—"}</dd>
                <dt>{en ? "Last Push at this device" : "この端末の最終Push受信"}</dt><dd>{receipt ? new Date(receipt.at).toLocaleString(locale === "en" ? "en-US" : "ja-JP", { timeZone: "Asia/Tokyo" }) : (en ? "No record" : "記録なし")}</dd>
                <dt>{en ? "Display processing" : "通知表示処理"}</dt><dd>{receipt ? receipt.status === "shown" ? (en ? "Display request completed" : "表示要求完了") : (en ? "Failed" : "表示処理失敗") : "—"}</dd>
              </dl>}
              {device?.kind === "iosBrowser" && <p className="mt-2 text-xs font-bold text-amber-800">{en ? "On iOS, open the installed Home Screen app, then register this device." : "iPhone/iPadはホーム画面に追加したPWAから開き、端末登録してください。"}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={() => { void refreshDevice(); void refresh(); }} disabled={busy} className="tap-target rounded border border-teal-200 bg-white px-3 py-2 text-xs font-bold text-water">{en ? "Refresh diagnostics" : "診断を更新"}</button>
                <button onClick={() => void testDeviceDisplay()} disabled={busy || device?.permission !== "granted" || !device?.active} className="tap-target rounded border border-teal-200 bg-white px-3 py-2 text-xs font-bold text-water disabled:opacity-40">{en ? "Local display test" : "端末表示テスト（FCMなし）"}</button>
              </div>
              {diagMessage && <p role="status" className="mt-2 text-xs font-bold">{diagMessage}</p>}
              <p className="mt-2 text-xs text-slate-500">{en ? "Local diagnostic only. Display completion is not proof of visibility." : "端末内の診断です。受信・表示要求の記録は通知が目に見えたことを保証するものではありません。旧版での受信記録はありません。"}</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button disabled={busy} onClick={() => void change("registerPush")} className="tap-target rounded bg-water px-4 py-2 text-sm font-black text-white disabled:opacity-40">{data.push ? (en ? "Register this device again" : "この端末を再登録") : (en ? "Allow notifications and tips" : "通知を許可して利用ヒントを受け取る")}</button>
              {data.push && <button disabled={busy} onClick={() => void change("disablePush")} className="tap-target rounded border border-slate-300 px-4 py-2 text-sm font-bold">{en ? "Turn off" : "プッシュOFF"}</button>}
            </div>
          </div>
        </section>
        <section aria-label={en ? "Messages" : "お知らせ一覧"} className="space-y-3">
          {data.items.length === 0 && <p className="rounded bg-white p-6 text-center text-sm text-slate-500">{en ? "No messages yet." : "まだお知らせはありません。"}</p>}
          {data.items.map(item => <article key={item.id} className={`rounded border bg-white p-4 shadow-soft ${opened === item.id ? "border-water ring-2 ring-teal-100" : "border-teal-100"}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-500">{new Date(item.createdAt).toLocaleString(locale === "en" ? "en-US" : "ja-JP", { timeZone: "Asia/Tokyo" })}</span>
              {item.test && <span className="text-xs font-black text-amber-700">TEST</span>}
              {!item.readAt && <span className="rounded-full bg-coral px-2 py-1 text-xs font-bold text-white">{en ? "New" : "未読"}</span>}
            </div>
            <h2 className="mt-2 text-lg font-black text-ink break-words">{item.title}</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700 break-words">{item.body}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button disabled={busy} onClick={() => void read(item.id, item.destination)} className="tap-target rounded bg-water px-4 py-2 text-sm font-bold text-white">{en ? "Open" : DESTINATIONS.find(d => d.path === item.destination)?.label + "へ"}</button>
              {!item.readAt && <button disabled={busy} onClick={() => void read(item.id)} className="tap-target rounded border border-teal-200 px-4 py-2 text-sm font-bold text-water">{en ? "Mark as read" : "既読にする"}</button>}
            </div>
          </article>)}
        </section>
      </>}
    </main>
    {data?.preview && welcomePreview && <PushWelcomeCard offer={{ uid, setup: data }} manualPreview registrationAllowed={welcomePreview.registrationAllowed} onClose={() => setWelcomePreview(null)} onRegistered={() => { void refresh(); void refreshDevice(); }} />}
  </>;
}
