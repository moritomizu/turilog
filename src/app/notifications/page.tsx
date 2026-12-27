"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AuthGate } from "@/components/AuthGate";
import { PageHeader } from "@/components/PageHeader";
import { getInbox, markInbox, updateInbox, type InboxState } from "@/lib/growthInboxClient";
import { getLocaleFromPathname, localizePath } from "@/lib/i18n";
import { DESTINATIONS, validDeliveryId } from "@/lib/growthCampaigns";
import { requestPushToken } from "@/lib/notificationSettings";
import { getFirebaseAuth } from "@/lib/firebase";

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
  const handled = useRef(false);
  async function refresh() {
    try { setData(await getInbox()); setError(""); }
    catch (e) { setError((e as Error).message); }
    finally { setReady(true); }
  }
  useEffect(() => { void refresh(); }, [uid]);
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
      let payload: Record<string, unknown> = { action, enabled };
      if (action === "registerPush") {
        // Permission request occurs directly from the user's button click.
        const token = await requestPushToken();
        if (getFirebaseAuth().currentUser?.uid !== uid) throw new Error("アカウントが変わりました。");
        payload = { action, token };
      }
      setData(await updateInbox(payload));
      window.dispatchEvent(new Event("growth-inbox-changed"));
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
  return <>
    <PageHeader title={en ? "Notifications" : "お知らせ"} actionHref="/settings/notifications" actionLabel={en ? "Settings" : "通知設定"} />
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-5">
      <section className="rounded border border-teal-100 bg-white p-5 shadow-soft">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-black text-ink">{en ? "Messages from TSURILOGUE" : "TSURILOGUEからのお知らせ"}</h1>
          {data && <span className="shrink-0 rounded-full bg-foam px-3 py-1 text-xs font-black text-water">{data.unread}{en ? " unread" : "件 未読"}</span>}
        </div>
        <p className="mt-2 text-sm leading-6 text-slate-600">{en ? "Receive useful tips for logging and enjoying your catches. You choose whether to receive them." : "釣果記録のヒントや便利な機能をご案内します。受け取るかどうかはいつでも変更できます。"}</p>
        {data?.preview && <p className="mt-2 text-xs font-bold text-amber-700">プレビュー環境のテスト通知のみ表示しています。</p>}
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
            {!data.preview && !data.legacyEnabled && <Link href={localizePath("/settings/notifications", locale)} className="mt-2 block text-xs font-bold text-water underline">{en ? "Enable notifications first" : "先に通常のプッシュ通知を有効にする"}</Link>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button disabled={busy || !data.inbox || (!data.preview && !data.legacyEnabled)} onClick={() => void change("registerPush")} className="tap-target rounded bg-water px-4 py-2 text-sm font-black text-white disabled:opacity-40">{data.push ? (en ? "Register this device again" : "この端末を再登録") : (en ? "Enable on this device" : "この端末で受け取る")}</button>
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
  </>;
}
