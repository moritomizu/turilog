"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthGate } from "@/components/AuthGate";
import { PageHeader } from "@/components/PageHeader";
import { growthRequest } from "@/lib/growthInboxClient";
import { DEVICE_LABELS, type DeviceKind } from "@/lib/pushDeviceDiagnostics";
import { DESTINATIONS, SEGMENTS, type CampaignDraft } from "@/lib/growthCampaigns";

type Counts = { matched: number; optedIn: number; cooling: number; available: number; inbox: number; push: number };
type History = { id: string; title: string; segment: string; test: boolean; createdAt: string; state: string; target: number; inbox: number; pushAccepted: number; pushFailed: number; pushUnknown: number; read: number; clicked: number; pushOpened: number; posted: number | null; matured: boolean };
type Overview = { preview: boolean; canSendLive: boolean; maxBatch: number; profiles: number; legacyPush: number; inboxOpted: number; pushOpted: number; segments: (Counts & { id: string })[]; history: History[] };
type Preview = Counts & { challenge: string; canSend: boolean; testDevice?: { kind: DeviceKind; registeredAt: string | null } | null };
type Result = { id: string; inbox: number; pushAccepted: number; pushFailed: number; skipped: number; target: number; incomplete: boolean };
const endpoint = "/api/admin/growth-campaigns";
const card = "rounded-lg border border-teal-100 bg-white p-4 shadow-soft sm:p-5";
const control = "mt-1 w-full rounded border border-slate-300 bg-white px-3 py-3 text-base text-ink";
const button = "tap-target rounded bg-water px-4 py-3 text-sm font-black text-white disabled:opacity-40";
const initial: CampaignDraft = { segment: "never", title: "", body: "", destination: "/post", push: false, test: true };
const templates = [
  { label: "初回投稿", title: "スマホに眠っている、あの日の一匹。", body: "釣れた魚の写真を、あなただけの釣果記録に残してみませんか？過去の釣果から始められます。", segment: "never", destination: "/post" },
  { label: "2回目の投稿", title: "次の一匹も、あなたの記録に。", body: "次の釣果を記録して、これまでの釣果を振り返ってみましょう。", segment: "single", destination: "/post" },
  { label: "久しぶりの利用", title: "あの日の釣果、覚えていますか？", body: "これまでの記録を振り返って、次の釣行に生かしてみませんか？", segment: "inactive", destination: "/catches" }
] as const;
const fmt = (n: number) => n.toLocaleString("ja-JP");
export default function Page() {
  return <AuthGate skipOnboardingCheck>{u => <Campaigns key={u.uid} />}</AuthGate>;
}
function Campaigns() {
  const [data, setData] = useState<Overview | null>(null);
  const [draft, setDraft] = useState<CampaignDraft>(initial);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  async function reload() {
    setLoading(true);
    try { const next = await growthRequest<Overview>(endpoint); setData(next); }
    catch (e) { setError((e as Error).message); setData(null); }
    finally { setLoading(false); }
  }
  useEffect(() => { void reload(); }, []);
  function change(next: Partial<CampaignDraft>) {
    setDraft(d => ({ ...d, ...next })); setPreview(null); setConfirmed(false); setResult(null); setError("");
  }
  async function check() {
    setBusy(true); setError(""); setPreview(null); setConfirmed(false); setResult(null);
    try { setPreview(await growthRequest<Preview>(endpoint, { action: "preview", draft })); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function send() {
    if (!preview || !confirmed || !preview.canSend || !preview.inbox || busy) return;
    setBusy(true); setError(""); setResult(null); setConfirmed(false);
    try {
      const response = await growthRequest<Result>(endpoint, { action: "send", draft, challenge: preview.challenge, confirmed: true });
      setResult(response);
    } catch (e) { setError((e as Error).message + " 再送信せず、先に履歴をご確認ください。"); }
    finally { setPreview(null); await reload(); setBusy(false); }
  }
  return <>
    <PageHeader title="グロース配信" actionHref="/admin" actionLabel="管理者TOP" />
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-black text-ink sm:text-3xl">PWA Growth</h1><p className="mt-1 text-sm text-slate-600">利用ヒントの配信と、釣果投稿につながった行動の計測</p></div>
        <Link href="/ja/admin/growth" className="rounded border border-teal-200 bg-white px-3 py-2 text-sm font-bold text-water">グロース分析へ</Link>
      </div>
      {error && <div role="alert" className="rounded bg-rose-50 p-3 text-sm font-bold text-rose-800">{error}</div>}
      {loading && !data && <p className="p-4 text-sm text-slate-500">利用状況を読み込んでいます…</p>}
      {!data && !loading && <button className={button} onClick={() => void reload()}>再読み込み</button>}
      {data && <>
        <div className="rounded border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-900">
          {data.preview ? "プレビュー環境：実ユーザーへの配信はできません。テストは自分宛て・本番と分離した通知欄のみです。" : data.canSendLive ? "本配信は1日1回・最大50名、同じユーザーには7日間配信しません。" : "本配信は現在停止中、または権限がありません。自分宛てテストのみ可能です。"}
        </div>
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[["一般ユーザー", data.profiles], ["通常Push設定＋登録トークンあり", data.legacyPush], ["利用ヒント受信同意", data.inboxOpted], ["利用ヒントPush登録あり", data.pushOpted]].map(([label, count]) => <div className={card} key={label}><p className="text-xs font-bold leading-5 text-slate-600">{label}</p><p className="mt-2 text-2xl font-black tabular-nums text-ink">{fmt(Number(count))}<span className="ml-1 text-xs text-slate-500">人</span></p></div>)}
        </section>
        <p className="px-1 text-xs leading-5 text-slate-500">既存Pushトークンの登録数は到達保証ではありません。利用ヒントは別途受信同意が必要です。{data.preview && "利用ヒントの同意数はプレビュー環境の値です。"}</p>
        <section className={card}>
          <h2 className="text-lg font-black">対象セグメント</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[490px] text-left text-sm">
              <thead className="border-b border-teal-100 text-xs text-slate-500"><tr><th className="p-2">条件</th><th className="p-2 text-right">該当</th><th className="p-2 text-right">同意済</th><th className="p-2 text-right">配信可能</th><th className="p-2 text-right">今回のPush候補</th></tr></thead>
              <tbody>{data.segments.map(s => <tr key={s.id} className="border-b border-slate-100"><td className="p-2 font-bold"><button disabled={busy} className="text-left text-water underline" onClick={() => change({ segment: s.id as CampaignDraft["segment"] })}>{SEGMENTS.find(v => v.id === s.id)?.label}</button></td><td className="p-2 text-right tabular-nums">{s.matched}</td><td className="p-2 text-right tabular-nums">{s.optedIn}</td><td className="p-2 text-right tabular-nums">{s.available}</td><td className="p-2 text-right tabular-nums">{s.push}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">配信可能＝受信同意あり、7日以内の配信なし。1回あたり最大{data.maxBatch}人。内部アカウントは除外します。</p>
        </section>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <section className={card}>
            <h2 className="text-lg font-black">配信メッセージ作成</h2>
            <div className="mt-3 flex flex-wrap gap-2">{templates.map(({ label, ...t }) => <button key={label} disabled={busy} className="rounded-full border border-teal-200 px-3 py-2 text-xs font-bold text-water" onClick={() => change(t)}>{label}</button>)}</div>
            <fieldset disabled={busy} className="mt-4 space-y-4">
              <label className="block text-sm font-bold">配信モード<select value={draft.test ? "test" : "live"} onChange={e => change({ test: e.target.value === "test" })} className={control}><option value="test">自分宛てテスト</option><option value="live" disabled={!data.canSendLive}>一般ユーザーへ本配信</option></select></label>
              <label className="block text-sm font-bold">対象セグメント<select value={draft.segment} onChange={e => change({ segment: e.target.value as CampaignDraft["segment"] })} className={control}>{SEGMENTS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
              <label className="block text-sm font-bold">タイトル<input value={draft.title} onChange={e => change({ title: e.target.value })} maxLength={80} className={control} placeholder="スマホに眠っている、あの日の一匹。" /></label>
              <label className="block text-sm font-bold">本文<textarea value={draft.body} onChange={e => change({ body: e.target.value })} maxLength={180} rows={4} className={control} placeholder="釣果記録のヒントを入力" /><span className="block text-right text-xs text-slate-500">{draft.body.length}/180</span></label>
              <label className="block text-sm font-bold">タップ後の遷移先<select value={draft.destination} onChange={e => change({ destination: e.target.value })} className={control}>{DESTINATIONS.map(d => <option key={d.path} value={d.path}>{d.label}</option>)}</select></label>
              <label className="flex items-start gap-3 text-sm font-bold"><input type="checkbox" checked={draft.push} onChange={e => change({ push: e.target.checked })} className="mt-0.5 h-5 w-5 accent-teal-700" /><span>アプリ内通知に加えてPushも送る<span className="mt-1 block text-xs font-normal text-slate-500">Pushに同意・端末登録済みのユーザーのみ。</span></span></label>
            </fieldset>
            <button className={`mt-4 w-full ${button}`} disabled={busy || !draft.title.trim() || !draft.body.trim()} onClick={() => void check()}>{busy ? "処理中…" : "配信対象を事前確認"}</button>
          </section>
          <section className={card}>
            <h2 className="text-lg font-black">通知プレビュー</h2>
            <div className="mt-3 rounded-2xl bg-slate-100 p-4">
              <div className="rounded-xl bg-white p-4 shadow-sm"><p className="text-xs font-bold text-water">TSURILOGUE {draft.test && "・テスト"}</p><h3 className="mt-2 break-words font-black">{draft.title || "タイトル"}</h3><p className="mt-2 min-h-10 whitespace-pre-wrap break-words text-sm leading-6">{draft.body || "本文"}</p><p className="mt-3 text-xs font-bold text-water">{DESTINATIONS.find(d => d.path === draft.destination)?.label} →</p></div>
            </div>
            {preview && <div className="mt-4 space-y-3 rounded border border-teal-200 bg-foam p-3">
              <h3 className="font-black">配信前確認</h3>
              <dl className="grid grid-cols-2 gap-2 text-sm"><dt>セグメント該当</dt><dd className="text-right font-black">{preview.matched}人</dd><dt>受信同意済</dt><dd className="text-right font-black">{preview.optedIn}人</dd><dt>配信間隔で除外</dt><dd className="text-right font-black">{preview.cooling}人</dd><dt>配信可能</dt><dd className="text-right font-black">{preview.available}人</dd><dt>今回のアプリ内通知</dt><dd className="text-right text-lg font-black text-water">{preview.inbox}人</dd><dt>うちPush候補</dt><dd className="text-right text-lg font-black text-water">{preview.push}人</dd></dl>
              {draft.test && <p className="text-xs font-black text-amber-800">あなた自身にのみテスト通知を登録します。</p>}
              {draft.test && draft.push && preview.push > 0 && <div className="rounded bg-white p-2 text-xs font-bold"><p>Push登録先：{preview.testDevice ? DEVICE_LABELS[preview.testDevice.kind] : "未確認（スマホPWAから再登録してください）"}</p>{preview.testDevice?.registeredAt && <p className="mt-1 font-normal text-slate-600">{new Date(preview.testDevice.registeredAt).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}</p>}</div>}
              {preview.available > preview.inbox && <p className="text-xs font-bold text-amber-800">上限により今回の配信は{preview.inbox}人のみ。</p>}
              {draft.push && preview.push === 0 && <p className="text-xs font-bold text-amber-800">Push対象なし。{draft.test && "通知欄から自分の端末を登録してください。"}</p>}
              <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} className="h-5 w-5 accent-teal-700" />内容と対象人数を確認しました</label>
              <button className="tap-target w-full rounded bg-coral px-4 py-3 text-sm font-black text-white disabled:opacity-40" disabled={busy || !confirmed || !preview.canSend || !preview.inbox || (draft.test && draft.push && !preview.push)} onClick={() => void send()}>{draft.test ? "自分にテスト送信" : "本配信を実行"}</button>
              <p className="text-xs text-slate-500">確認は5分間有効です。対象や内容が変わると再確認が必要です。</p>
            </div>}
            {result && <div role="status" className="mt-4 rounded bg-foam p-3 text-sm leading-6"><p className="font-black text-water">{result.incomplete ? "一部処理未確定・履歴を確認" : "配信処理完了"}</p><p>アプリ内通知 {result.inbox}/{result.target} 人</p><p>FCM受付 {result.pushAccepted}人 / 失敗・未確定 {result.pushFailed}人 / 除外 {result.skipped}人</p><Link href="/ja/notifications" className="font-bold text-water underline">自分の通知欄へ</Link></div>}
            <Link href="/ja/notifications" className="mt-4 block text-sm font-bold text-water underline">受信設定・自分の通知欄を開く</Link>
          </section>
        </div>
        <section className={card}>
          <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-black">配信履歴と反応</h2><button disabled={loading || busy} onClick={() => void reload()} className="rounded border border-teal-200 px-3 py-2 text-xs font-bold text-water">更新</button></div>
          {data.history.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">配信履歴はまだありません。</p> : <div className="mt-3 space-y-3">
            {data.history.map(item => <article key={item.id} className="rounded border border-teal-100 p-3">
              <div className="flex flex-wrap items-center gap-2"><h3 className="break-words font-black">{item.title}</h3>{item.test && <span className="rounded bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800">TEST</span>}<span className="text-xs font-bold text-slate-500">{item.state === "completed" ? "処理完了" : "一部処理・確認要"}</span></div>
              <p className="mt-1 text-xs text-slate-500">{new Date(item.createdAt).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })} / {item.test ? "自分宛て" : SEGMENTS.find(s => s.id === item.segment)?.label}</p>
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">{[["通知登録", item.inbox + "/" + item.target], ["FCM受付", item.pushAccepted], ["Push失敗/未確定", item.pushFailed + "/" + item.pushUnknown], ["既読", item.read], ["誘導クリック", item.clicked], ["7日以内の投稿者", item.posted === null ? "—" : item.posted]].map(([label, n]) => <div key={label} className="rounded bg-foam p-2"><p className="text-[11px] text-slate-500">{label}</p><p className="mt-1 text-lg font-black tabular-nums">{n}</p></div>)}</div>
              <p className="mt-2 text-xs text-slate-500">Push経由で通知欄を開いた人数：{item.pushOpened}{item.test ? " / テストは投稿効果から除外" : item.matured ? " / 7日間の観測終了" : " / 観測中"}</p>
            </article>)}
          </div>}
          <p className="mt-3 text-xs leading-5 text-slate-500">FCM受付は端末到達や閲覧の保証ではありません。投稿者数は配信後7日以内に投稿した対象ユーザー数（残存する投稿ベース）で、配信の因果効果を示すものではありません。</p>
        </section>
      </>}
    </main>
  </>;
}
