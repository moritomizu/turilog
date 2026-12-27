"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AuthGate } from "@/components/AuthGate";
import { PageHeader } from "@/components/PageHeader";
import { getFirebaseAuth } from "@/lib/firebase";
import { getLocaleFromPathname, localizePath } from "@/lib/i18n";
import type { GrowthSummary, GrowthUser } from "@/lib/growthAnalytics";

type Dashboard = { summary: GrowthSummary; users: GrowthUser[]; page: number; pageSize: number; total: number; authAvailable: boolean; loadedAt: number };
type Post = { id: string; fishType: string; sizeCm: number | null; createdAt: string | null; caughtAt: string | null; public: boolean; group: boolean; tournament: boolean; relation: "own" | "sentProxy" | "receivedProxy" };
type Detail = { user: GrowthUser; posts: Post[]; features: Record<"groups" | "tournaments" | "aiReports" | "groupsCreated" | "tournamentsCreated", number | null>; postPage: number; postPageSize: number; postTotal: number; authAvailable: boolean; loadedAt: number };
const date = (value: string | null) => value ? new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value)) : "不明";
const dateTime = (value: string | null) => value ? new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : "不明";
const num = (value: number) => value.toLocaleString("ja-JP");
const card = "rounded-lg border border-teal-100 bg-white p-4 shadow-soft dark:border-slate-700 dark:bg-slate-900";
const control = "rounded border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-ink dark:border-slate-600 dark:bg-slate-800 dark:text-white";
const btn = "tap-target rounded bg-water px-3 py-2 text-sm font-black text-white disabled:opacity-40";
const muted = "text-xs font-medium leading-5 text-slate-500 dark:text-slate-400";

async function getData<T>(params: URLSearchParams, signal: AbortSignal): Promise<T> {
  const token = await getFirebaseAuth().currentUser?.getIdToken();
  if (!token) throw new Error("ログイン情報が取得できませんでした。");
  const res = await fetch(`/api/admin/growth?${params}`, { headers: { Authorization: `Bearer ${token}` }, signal, cache: "no-store" });
  const json = await res.json();
  if (!res.ok) throw new Error(typeof json.error === "string" ? json.error : "利用状況を取得できませんでした。");
  return json as T;
}
export default function AdminGrowthPage() {
  return <AuthGate skipOnboardingCheck>{user => <Growth key={user.uid} />}</AuthGate>;
}
function Growth() {
  const locale = getLocaleFromPathname(usePathname());
  const [days, setDays] = useState<30 | 60 | 90>(30);
  const [includeInternal, setIncludeInternal] = useState(false);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [postPage, setPostPage] = useState(1);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailError, setDetailError] = useState("");
  const [detailWorking, setDetailWorking] = useState(false);
  const detailRef = useRef<HTMLElement>(null);
  useEffect(() => {
    try {
      const uid = sessionStorage.getItem("tsurilogue:adminGrowthUser");
      sessionStorage.removeItem("tsurilogue:adminGrowthUser");
      if (uid && /^[A-Za-z0-9_-]{1,128}$/.test(uid)) setSelected(uid);
    } catch { /* manual search remains available */ }
  }, []);
  useEffect(() => {
    const c = new AbortController();
    setWorking(true); setError(""); setDashboard(null);
    const params = new URLSearchParams({ days: String(days), includeInternal: String(includeInternal), page: String(page), q: query, status });
    getData<Dashboard>(params, c.signal).then(data => {
      if (!c.signal.aborted) setDashboard(data);
    }).catch(e => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : "読み込みエラー"); })
      .finally(() => { if (!c.signal.aborted) setWorking(false); });
    return () => c.abort();
  }, [days, includeInternal, page, query, status, revision]);
  useEffect(() => {
    setDetail(null); setDetailError("");
    if (!selected) { setDetailWorking(false); return; }
    const c = new AbortController();
    setDetailWorking(true);
    getData<Detail>(new URLSearchParams({ uid: selected, days: String(days), postPage: String(postPage) }), c.signal)
      .then(data => { if (!c.signal.aborted) setDetail(data); })
      .catch(e => { if (!c.signal.aborted) setDetailError(e instanceof Error ? e.message : "読み込みエラー"); })
      .finally(() => { if (!c.signal.aborted) setDetailWorking(false); });
    return () => c.abort();
  }, [selected, days, postPage, revision]);
  useEffect(() => { if (selected) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [selected]);
  function openUser(uid: string) { if (selected === uid) { detailRef.current?.scrollIntoView({ behavior: "smooth" }); return; } setSelected(uid); setPostPage(1); setDetail(null); }
  const s = dashboard?.summary;
  return <>
    <PageHeader title="グロース分析" actionHref="/admin" actionLabel="管理TOP" />
    <main className="mx-auto max-w-6xl space-y-4 px-4 py-5 text-ink dark:text-white">
      <div className="flex justify-end"><Link href={localizePath("/admin/growth-campaigns", locale)} className={btn}>PWA Growth・配信管理</Link></div>
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h1 className="text-2xl font-black">Growth Intelligence</h1><p className={muted}>登録・釣果投稿からサービスの成長と定着を確認</p></div>
          <button className={btn} disabled={working} onClick={() => setRevision(v => v + 1)}>更新</button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div className="flex rounded border border-teal-100">
            {([30,60,90] as const).map(d => <button key={d} aria-pressed={days === d} className={`px-3 py-2 text-sm font-black ${days === d ? "bg-water text-white" : "bg-white text-ink dark:bg-slate-800 dark:text-white"}`} onClick={() => {setDays(d); setPage(1); setPostPage(1);}}>{d}日</button>)}
          </div>
          <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={includeInternal} onChange={e => {setIncludeInternal(e.target.checked); setPage(1);}} /> 運営・テスターを含める</label>
        </div>
        {dashboard && <p className={`${muted} mt-3`}>取得: {dateTime(new Date(dashboard.loadedAt).toISOString())} JST（約1分キャッシュ）</p>}
      </section>
      {working && <p className={card} role="status">データを集計しています…</p>}
      {error && <p className={card} role="alert">{error}</p>}
      {s && <>
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric label="登録プロフィール" value={num(s.profiles)} note={`運営・テスター ${s.internalProfiles}人（初期除外）`} />
          <Metric label={`新規登録・${days}日`} value={num(s.registrations)} note={`登録日不明 ${s.unknownRegistrationDates}人`} />
          <Metric label={`釣果を投稿した人・${days}日`} value={num(s.postingUsers)} note="実際の投稿者を数える" />
          <Metric label={`釣果投稿数・${days}日`} value={num(s.posts)} note={`投稿日時不明 ${s.unknownPostDates}件`} />
          <Metric label={`最終ログインが期間内`} value={num(s.loginUsers)} note={`ログイン日時不明 ${s.unknownLoginDates}人・MAUとは異なる`} />
          <Rate title="7日以内の初回投稿" rate={s.firstPostRate} />
          <Rate title="60日以内の2回目投稿" rate={s.repeatPostRate} />
          <Metric label="運営・テスター" value={num(s.internalProfiles)} note="設定済みUIDとtesterプラン" />
        </section>
        {(!dashboard.authAvailable || s.unknownRegistrationDates > 0 || s.profileDateCount > 0 || s.orphanPosts > 0) && <section className="rounded border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900">
          {!dashboard.authAvailable && <p>Firebase Authの日付を取得できませんでした。ログイン時に記録済みの日付のみを使用します。</p>}
          {s.unknownRegistrationDates > 0 && <p>登録日時不明の{s.unknownRegistrationDates}人は新規登録・定着率の分母から除外しています。</p>}
          {s.profileDateCount > 0 && <p>{s.profileDateCount}人はログイン時のAuthメタデータを使用しています。</p>}
          {s.orphanPosts > 0 && <p>投稿者プロフィールのない{s.orphanPosts}件はKPI集計から除外しています。</p>}
        </section>}
        <section className="grid gap-3 lg:grid-cols-2">
          <Series title="新規登録の推移" data={s.daily.map(d=>({date:d.date,value:d.registrations}))} color="bg-teal-600" />
          <Series title="釣果投稿の推移" data={s.daily.map(d=>({date:d.date,value:d.posts}))} color="bg-sky-600" />
        </section>
        <section className={card}>
          <h2 className="text-lg font-black">登録時の流入経路</h2>
          <p className={muted}>保存済みUTM/ref。過去の未計測分・上書きされた履歴は復元できません。初回流入と断定しません。</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm"><thead className="bg-foam text-ink"><tr><th className="p-2">流入元</th><th className="p-2 text-right">登録数</th><th className="p-2 text-right">現在投稿あり</th></tr></thead>
            <tbody>{s.sources.length ? s.sources.map(r => <tr className="border-b border-teal-50 dark:border-slate-700" key={r.source}><td className="p-2 break-all">{r.source}</td><td className="p-2 text-right">{r.registrations}</td><td className="p-2 text-right">{r.posted}</td></tr>) : <tr><td className="p-2" colSpan={3}>期間内の登録情報なし</td></tr>}</tbody></table>
          </div>
        </section>
      </>}
      {selected && <section ref={detailRef} className={`${card} scroll-mt-24`} aria-label="ユーザー詳細">
        <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-black">ユーザー詳細・釣果投稿</h2><button className={control} onClick={()=>{setSelected(null);setDetail(null);}}>閉じる</button></div>
        {detailWorking && <p role="status" className="mt-3">読み込み中…</p>}
        {detailError && <p role="alert" className="mt-3 text-red-700">{detailError}</p>}
        {detail && <UserDetail detail={detail} locale={locale} onPage={setPostPage} />}
      </section>}
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-black">ユーザー利用状況</h2>{dashboard && <span className={muted}>{num(dashboard.total)}件</span>}</div>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();setPage(1);setQuery(search.trim());}}>
          <input aria-label="ユーザー検索" placeholder="名前・メール・UID" className={`${control} min-w-0 flex-1`} value={search} onChange={e=>setSearch(e.target.value)} maxLength={254}/>
          <button className={btn}>検索</button>
          <select aria-label="投稿状況" value={status} className={control} onChange={e=>{setStatus(e.target.value);setPage(1);}}>
            <option value="all">すべて</option><option value="posting">期間内投稿あり</option><option value="never">投稿なし</option><option value="inactive">期間内投稿なし</option>
          </select>
        </form>
        {dashboard && <>
          <div className="mt-3 overflow-x-auto"><table className="min-w-[800px] w-full text-left text-sm">
            <thead className="bg-foam text-ink"><tr>{["ユーザー","登録日","最終ログイン","最終投稿","累計 / 期間内","プラン","詳細"].map(h=><th key={h} className="p-2 whitespace-nowrap">{h}</th>)}</tr></thead>
            <tbody>{dashboard.users.map(u=><tr key={u.uid} className="border-b border-teal-50 dark:border-slate-700">
              <td className="max-w-[225px] p-2"><p className="font-bold break-words">{u.name || "名前未設定"}</p><p className={`${muted} break-all`}>{u.email || u.uid}</p>{u.internal && <span className="text-xs text-water">運営・テスター</span>}</td>
              <td className="whitespace-nowrap p-2">{date(u.registeredAt)}</td><td className="whitespace-nowrap p-2">{date(u.lastLoginAt)}</td><td className="whitespace-nowrap p-2">{date(u.lastPostAt)}</td>
              <td className="whitespace-nowrap p-2 font-bold">{u.totalPosts} / {u.periodPosts}</td><td className="p-2">{u.plan}</td>
              <td className="p-2"><button className={btn} onClick={()=>openUser(u.uid)}>投稿を見る</button></td>
            </tr>)}</tbody>
          </table></div>
          {!dashboard.users.length && <p className="mt-4 text-sm text-slate-500">該当するユーザーはいません。</p>}
          <Pager page={dashboard.page} total={dashboard.total} size={dashboard.pageSize} onPage={setPage}/>
        </>}
      </section>
      <p className={muted}>登録数はユーザープロフィールにひもづく認証情報、釣果投稿は現在保存されているレコードから集計。削除済み投稿と全画面の閲覧ログは含みません。正確な位置情報、非公開写真、個人メモは表示しません。</p>
    </main>
  </>;
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className={card}><p className="text-sm font-bold text-slate-600 dark:text-slate-300">{label}</p><p className="mt-2 text-3xl font-black tabular-nums text-water">{value}</p><p className={`${muted} mt-1`}>{note}</p></div>;
}
function Rate({title,rate}:{title:string;rate:GrowthSummary["firstPostRate"]}) {
  return <Metric label={title} value={rate.percentage === null ? "—" : `${rate.percentage}%`} note={`直近90日登録・観測期間満了 ${rate.converted}/${rate.eligible}人`} />;
}
function Series({title,data,color}:{title:string;data:{date:string;value:number}[];color:string}) {
  const max = Math.max(1,...data.map(d=>d.value));
  const sum = data.reduce((n,d)=>n+d.value,0);
  return <section className={card}><div className="flex items-center justify-between"><h2 className="font-black">{title}</h2><span className="text-xl font-black text-water">{num(sum)}件</span></div>
    <div className="mt-4 flex h-32 items-end gap-px border-b border-slate-300" role="img" aria-label={`${title}。合計${sum}件、日次最大${Math.max(0,...data.map(d=>d.value))}件`}>
      {data.map(d=><div key={d.date} className={`min-w-0 flex-1 rounded-t-sm ${color}`} title={`${d.date}: ${d.value}件`} style={{height:`${d.value/max*100}%`}}/>)}
    </div><div className={`mt-1 flex justify-between ${muted}`}><span>{data[0]?.date}</span><span>{data[data.length-1]?.date}</span></div>
  </section>;
}
function Pager({page,total,size,onPage}:{page:number;total:number;size:number;onPage:(p:number)=>void}) {
  const pages=Math.max(1,Math.ceil(total/size));
  return <div className="mt-3 flex items-center justify-between gap-2">
    <button className={btn} disabled={page<=1} onClick={()=>onPage(page-1)}>前へ</button><span className={muted}>{page} / {pages} ページ</span><button className={btn} disabled={page>=pages} onClick={()=>onPage(page+1)}>次へ</button>
  </div>;
}
function UserDetail({detail,locale,onPage}:{detail:Detail;locale:"ja"|"en";onPage:(p:number)=>void}) {
  const u=detail.user;
  return <div className="mt-3 space-y-4">
    <div className="flex flex-wrap justify-between gap-2">
      <div><h3 className="text-xl font-black">{u.name || "名前未設定"}</h3><p className={`${muted} break-all`}>{u.email} · {u.uid}</p></div>
      <a className={btn} href={localizePath("/admin/users",locale)} onClick={()=>{ try { sessionStorage.setItem("tsurilogue:adminGrantUser",u.uid); } catch { /* search manually */ } }}>機能権限を管理</a>
    </div>
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {[
        ["登録日",date(u.registeredAt)],["最終ログイン",dateTime(u.lastLoginAt)],["初回投稿",date(u.firstPostAt)],
        ["累計投稿",String(u.totalPosts)],["期間内投稿",String(u.periodPosts)],["代理投稿を受けた記録",String(u.receivedProxyPosts)],
        ["流入元",u.source],["プロフィール設定",u.onboarding?"完了":"未完了"],["プラン",u.plan],
        ["参加グループ",detail.features.groups],["参加大会",detail.features.tournaments],["AIレポート保存数",detail.features.aiReports],
        ["作成グループ",detail.features.groupsCreated],["作成大会",detail.features.tournamentsCreated]
      ].map(([k,v])=><div key={String(k)} className="rounded bg-foam p-2 text-ink"><dt className="text-xs text-slate-600">{k}</dt><dd className="font-black break-words">{v ?? "未取得"}</dd></div>)}
    </dl>
    <h3 className="font-black">投稿・本人の釣果記録（{detail.postTotal}件）</h3>
    <p className={muted}>代理投稿は投稿した記録と受けた記録を区別。公開設定済みの釣果は公開ページから写真・投稿内容を確認できます。</p>
    <div className="grid gap-2 sm:grid-cols-2">
      {detail.posts.map(p=><article key={p.id} className="rounded border border-teal-100 p-3 dark:border-slate-700">
        <div className="flex items-center justify-between gap-2"><h4 className="text-base font-black break-words">{p.fishType || "魚種未設定"} {p.sizeCm === null ? "" : `${p.sizeCm}cm`}</h4><span className={`shrink-0 rounded px-2 py-1 text-xs font-bold ${p.public?"bg-teal-100 text-teal-800":"bg-slate-100 text-slate-600"}`}>{p.public?"公開":"非公開"}</span></div>
        <p className={`${muted} mt-1`}>釣行日 {date(p.caughtAt)} · 投稿日 {dateTime(p.createdAt)}</p>
        <p className="mt-2 text-xs font-bold">{p.relation==="sentProxy"?"他者への代理投稿":p.relation==="receivedProxy"?"代理投稿を受けた記録":"本人投稿"}{p.group?" · グループ":""}{p.tournament?" · 大会":""}</p>
        {p.public && /^[A-Za-z0-9_-]+$/.test(p.id) && <Link className="mt-2 inline-block text-sm font-bold text-water underline" href={localizePath(`/embed/catches/${p.id}`,locale)} target="_blank" rel="noopener noreferrer">公開投稿を確認 ↗</Link>}
      </article>)}
    </div>
    {!detail.posts.length && <p className={muted}>釣果投稿はありません。</p>}
    <Pager page={detail.postPage} size={detail.postPageSize} total={detail.postTotal} onPage={onPage}/>
  </div>;
}
