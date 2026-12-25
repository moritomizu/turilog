"use client";

import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { CatchScanPanel } from "@/components/share/CatchScanPanel";
import { scanReportText,type ReportScan } from "@/lib/catchScan";
import { TripReportImageEditor } from "@/components/share/TripReportImageEditor";
import type { ResearchPhotoCandidate } from "@/lib/catchResearchPhoto";
import { AuthGate } from "@/components/AuthGate";
import { PageHeader } from "@/components/PageHeader";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  RESEARCH_FIELDS, RESEARCH_SLOTS, SLOT_LABELS, REVIEW_RATINGS, REVIEW_LABELS,
  analyzeResearch, jstDate, validDate, validateTrip, tripId, researchCandidatesForTrip, summarizeResearchSelection,
  calculatePersonMinutes, formatResearchPost, type ResearchCatchCandidate, type TripInput, type ResearchField, type ResearchSlot, type ReviewRating
} from "@/lib/catchResearch";
import { hasCatchResearchAccess, loadResearchCatchCatalog, loadResearchTrips, loadResearchReviews, saveResearchTrip, saveResearchReview, removeResearchTrip, removeResearchReview, type StoredTrip, type StoredReview } from "@/lib/catchResearchStore";

const inputClass="w-full rounded border border-teal-100 bg-white px-3 py-2 text-ink";
const cardClass="rounded-xl border border-teal-100 bg-white p-4 shadow-soft sm:p-6";
const buttonClass="rounded bg-water px-4 py-3 font-bold text-white disabled:opacity-40";
const secondaryClass="rounded border border-teal-200 bg-white px-3 py-2 font-bold text-water disabled:opacity-40";
const sourceText={captain:"船中総数（船長申告）",personal:"本人の釣果"};
const numberText=(n:number|null,d=1)=>n===null?"算出不可":n.toLocaleString("ja-JP",{maximumFractionDigits:d,minimumFractionDigits:d});
const percent=(n:number|null)=>n===null?"算出不可":(n>0?"+":"")+n.toFixed(1)+"%";
const errText=(e:unknown)=>e instanceof Error?e.message:"処理に失敗しました。";

type NumKey="count"|"personMinutes"|"measuredCount"|"largeCount"|"maxSizeCm"|"risingCount"|"risingMinutes"|"fallingCount"|"fallingMinutes";
type Draft=Omit<TripInput,NumKey>&Record<NumKey,string>;
const initial=(field:ResearchField="mcl3",date=jstDate()):Draft=>({
  field,date,slot:"am",source:"captain",count:"",personMinutes:"",measuredCount:"",largeCount:"",maxSizeCm:"",
  risingCount:"",risingMinutes:"",fallingCount:"",fallingMinutes:""
});
function toDraft(t:StoredTrip):Draft {
  const str=(n:number|null)=>n===null?"":String(n);
  return {field:t.field,date:t.date,slot:t.slot,source:t.source,count:str(t.count),personMinutes:str(t.personMinutes),
    measuredCount:str(t.measuredCount),largeCount:str(t.largeCount),maxSizeCm:str(t.maxSizeCm),
    risingCount:str(t.risingCount),risingMinutes:str(t.risingMinutes),fallingCount:str(t.fallingCount),fallingMinutes:str(t.fallingMinutes)};
}
const asNumber=(s:string)=>s.trim()===""?null:Number(s);
function toInput(d:Draft):TripInput {
  return {field:d.field,date:d.date,slot:d.slot,source:d.source,count:asNumber(d.count)??NaN,personMinutes:asNumber(d.personMinutes),
    measuredCount:asNumber(d.measuredCount),largeCount:asNumber(d.largeCount),maxSizeCm:asNumber(d.maxSizeCm),
    risingCount:asNumber(d.risingCount),risingMinutes:asNumber(d.risingMinutes),fallingCount:asNumber(d.fallingCount),fallingMinutes:asNumber(d.fallingMinutes)};
}

export default function CatchIntelligencePage() {
  return <><PageHeader title="Catch Intelligence" actionHref="/catches" actionLabel="釣果一覧"/><Suspense fallback={<main className="mx-auto max-w-xl p-4">振り返りページを読み込み中です。</main>}><PilotEntry/></Suspense></>;
}
function PilotEntry(){
  const search=useSearchParams();
  const date=search.get("date")??"";
  const initialDate=validDate(date)&&date<=jstDate()?date:jstDate();
  return <AuthGate>{user=><PilotGate key={user.uid+":"+initialDate} userId={user.uid} initialDate={initialDate}/>}</AuthGate>;
}
function PilotGate({userId,initialDate}:{userId:string;initialDate:string}) {
  const [allowed,setAllowed]=useState<boolean|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    hasCatchResearchAccess(userId)
      .then(value=>{if(active)setAllowed(value);})
      .catch(e=>{if(active){setError(errText(e));setAllowed(false);}});
    return ()=>{active=false;};
  },[userId]);
  if(allowed===null)return <main className="mx-auto max-w-xl p-4">実証実験の利用権限を確認しています。</main>;
  if(!allowed)return <main className="mx-auto max-w-xl p-4"><section className={cardClass}><h1 className="text-xl font-bold">実証実験は参加者限定です</h1><p className="mt-3 text-sm">MCL3・TaPiYoTaの実証実験は利用許可を受けたアカウント向けです。管理者にCatch Intelligenceの利用許可を依頼し、付与後にページを再読み込みしてください。</p>{error&&<p className="mt-2 text-sm text-rose-700">{error}</p>}</section></main>;
  return <Pilot userId={userId} initialDate={initialDate}/>;
}
function Pilot({userId,initialDate}:{userId:string;initialDate:string}) {
  const [trips,setTrips]=useState<StoredTrip[]>([]);
  const [reviews,setReviews]=useState<StoredReview[]>([]);
  const [draft,setDraft]=useState<Draft>(()=>initial("mcl3",initialDate));
  const [candidates,setCandidates]=useState<ResearchCatchCandidate[]>([]);
  const [photos,setPhotos]=useState<ResearchPhotoCandidate[]>([]);
  const [catchError,setCatchError]=useState("");
  const [catchLoading,setCatchLoading]=useState(true);
  const [catchReload,setCatchReload]=useState(0);
  const [reportId,setReportId]=useState("");
  const [editing,setEditing]=useState<StoredTrip|null>(null);
  const [consent,setConsent]=useState(false);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [field,setField]=useState<ResearchField>("mcl3");
  const [source,setSource]=useState<TripInput["source"]>("captain");
  const [slot,setSlot]=useState<ResearchSlot|"all">("all");
  const [month,setMonth]=useState(initialDate.slice(0,7));
  const [findingKey,setFindingKey]=useState("");
  const [rating,setRating]=useState<ReviewRating>("verify");
  const [note,setNote]=useState("");
  const [tideOpen,setTideOpen]=useState(false);
  const matching=useMemo(()=>researchCandidatesForTrip(candidates,draft.date,draft.field,draft.source),[candidates,draft.date,draft.field,draft.source]);
  const existing=trips.find(t=>t.id===tripId(draft));
  const reportTrip=trips.find(t=>t.id===reportId);
  useEffect(()=>{
    let active=true;
    setCatchLoading(true);setCatchError("");setCandidates([]);setPhotos([]);
    loadResearchCatchCatalog(userId).then(items=>{if(active){setCandidates(items.records);setPhotos(items.photos);}}).catch(e=>{if(active)setCatchError(errText(e));}).finally(()=>{if(active)setCatchLoading(false);});
    return ()=>{active=false;};
  },[userId,catchReload]);
  const analysis=useMemo(()=>analyzeResearch(trips,{field,source,slot,month}),[trips,field,source,slot,month]);
  const analysisFingerprint=useMemo(()=>JSON.stringify(analysis),[analysis]);
  // A review is always attached to the visible, exact analysis snapshot.
  useEffect(()=>{setFindingKey("");setRating("verify");setNote("");},[analysisFingerprint]);
  async function reload() {
    const [t,r]=await Promise.all([loadResearchTrips(userId),loadResearchReviews(userId)]);
    if(getFirebaseAuth().currentUser?.uid!==userId) throw new Error("再ログインしてください。");
    setTrips(t);setReviews(r);setReady(true);
  }
  useEffect(()=>{
    let active=true;
    Promise.all([loadResearchTrips(userId),loadResearchReviews(userId)]).then(([t,r])=>{
      if(active){setTrips(t);setReviews(r);setReady(true);}
    }).catch(e=>{if(active)setError("実証実験の保存領域に接続できません。Firestoreの公開設定と利用権限を確認してください。 "+errText(e));});
    return ()=>{active=false;};
  },[userId]);
  function set<K extends keyof Draft>(key:K,value:Draft[K]) {setDraft(d=>({...d,[key]:value}));setConsent(false);}
  function changeContext<K extends "field"|"date"|"slot"|"source">(key:K,value:Draft[K]) {
    if(draft[key]===value)return;
    if([draft.count,draft.personMinutes,draft.measuredCount,draft.largeCount,draft.maxSizeCm,draft.risingCount,draft.risingMinutes,draft.fallingCount,draft.fallingMinutes].some(v=>v!=="")
      && !window.confirm("釣行の条件を変更すると、誤った便・集計対象への転記を防ぐため入力済みの数値をクリアします。変更しますか？"))return;
    setDraft(d=>({...initial(d.field,d.date),slot:d.slot,source:d.source,[key]:value}));setConsent(false);setTideOpen(false);
  }
  function reset(){setEditing(null);setDraft(d=>({...initial(d.field,d.date),slot:d.slot,source:d.source}));setConsent(false);setTideOpen(false);}
  function applyCatchSelection(summary:ReturnType<typeof summarizeResearchSelection>,includeCount:boolean){
    setDraft(d=>({...d,measuredCount:String(summary.measuredCount),largeCount:String(summary.largeCount),maxSizeCm:summary.maxSizeCm===null?"":String(summary.maxSizeCm),
      ...(includeCount?{count:String(summary.count),risingCount:"",risingMinutes:"",fallingCount:"",fallingMinutes:""}:{})}));
    setConsent(false);setError("");setMessage(includeCount?"選択した釣果の匹数・サイズを下書きに反映しました。船中・本人の実数を確認して保存してください。":"計測サイズを下書きに反映しました。総釣果数は実数を入力してください。");
  }
  async function perform(fn:()=>Promise<void>) {
    if(busy)return;
    setBusy(true);setError("");setMessage("");
    try{await fn();}catch(e){setError(errText(e));}finally{setBusy(false);}
  }
  function save(e:FormEvent) {
    e.preventDefault();
    if(!ready||!consent||(!editing&&existing))return;
    const input=toInput(draft),err=validateTrip(input);
    if(err){setError(err);return;}
    void perform(async()=>{
      const id=await saveResearchTrip(userId,input,editing?.revision??null);
      reset();setMessage("釣行を保存しました。投稿文・ダイジェスト画像を作成できます。");setReportId(id);
      setField(input.field);setSource(input.source);setMonth(input.date.slice(0,7));
      try{await reload();}catch(e){setReady(false);setError("保存済みですが再読み込みに失敗しました。重複入力せず再読み込みしてください。 "+errText(e));}
    });
  }
  function edit(t:StoredTrip){
    setEditing(t);setDraft(toDraft(t));setConsent(false);
    setTideOpen(t.risingMinutes!==null||t.fallingMinutes!==null);
    document.getElementById("research-trip")?.scrollIntoView({behavior:"smooth"});
  }
  function remove(t:StoredTrip) {
    if(!ready||!window.confirm("この釣行記録を削除しますか？ 過去に保存した分析評価は、その時点のスナップショットとして残ります。"))return;
    void perform(async()=>{await removeResearchTrip(userId,t);if(editing?.id===t.id)reset();setMessage("釣行を削除しました。");try{await reload();}catch(e){setReady(false);setError("削除済みですが再読み込みに失敗しました。 "+errText(e));}});
  }
  function review(e:FormEvent) {
    e.preventDefault();if(!analysis||!findingKey||!ready)return;
    const snapshot=analysis;
    void perform(async()=>{await saveResearchReview(userId,snapshot,findingKey,rating,note);setFindingKey("");setNote("");setMessage("分析評価を保存しました。");try{await reload();}catch(e){setReady(false);setError("評価保存済みですが再読み込みに失敗しました。 "+errText(e));}});
  }
  function download(){
    const payload={version:"catch-research-v1",exportedAt:new Date().toISOString(),trips,reviews};
    const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="tsurilogue-catch-research-"+jstDate()+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const numberInput=(key:NumKey,label:string,opts:{step?:number;max?:number;required?:boolean}={})=>(
    <label className="block text-sm font-medium">{label}<input className={inputClass+" mt-1"} type="number" min={0} max={opts.max} step={opts.step??1} required={opts.required} value={draft[key]} onChange={e=>set(key,e.target.value)} placeholder={opts.required?"0も入力":"未記録"}/></label>
  );
  return <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6">
    <section className="rounded-xl bg-ink p-5 text-white sm:p-7">
      <p className="text-xs font-bold tracking-widest text-teal-200">TSURILOGUE / CATCH INTELLIGENCE</p>
      <h1 className="mt-2 text-2xl font-black sm:text-3xl">釣行の振り返り</h1>
      <p className="mt-3 text-sm leading-relaxed text-teal-50">記録した釣果から、その日の実釣記録を作成し、SNS投稿文・画像と分析に活用できます。</p>
      <div className="mt-4 flex flex-wrap gap-2"><a href="#research-trip" className="rounded bg-white px-4 py-3 text-sm font-bold text-ink">実釣記録を作成 ↓</a><a href="#research-history" className="rounded border border-teal-200 px-4 py-3 text-sm font-bold text-white">保存した記録・レポート</a></div>
      <p className="mt-3 text-xs text-teal-100">実証実験 V1.2.6：釣果入力補助・記録・統計分析・SNS用画像。MCL3限定のAI CATCH SCAN（API設定が必要）。SNS自動公開は行いません。</p>
    </section>
    <div aria-live="polite" className="space-y-2">
      {!ready&&!error&&<p className="text-sm">保存済みの記録を読み込み中です。</p>}
      {error&&<p className="rounded border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {message&&<p className="rounded bg-teal-50 p-3 text-sm text-water">{message}</p>}
      <div className="flex flex-wrap gap-2"><button className={secondaryClass} disabled={busy} onClick={()=>void perform(reload)}>再読み込み</button><button className={secondaryClass} disabled={!ready||busy} onClick={download}>自分の記録・評価をJSON出力</button></div>
    </div>
    {reportTrip&&<ResearchPostCard key={reportTrip.id+":"+reportTrip.revision} trip={reportTrip} userId={userId} photos={photos} loading={catchLoading} error={catchError} onClose={()=>setReportId("")}/>}
    <div className="grid gap-5 items-start lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
      <section className={cardClass} id="research-trip">
        <h2 className="text-xl font-black">{editing?"釣行記録を訂正":"実釣記録を追加"}</h2>
        <p className="mt-2 text-sm text-slate-600">日付・便・集計対象を選び、釣果ログから入力を補助します。釣果0匹や船中総数の手入力もできます。</p>
        <form onSubmit={save} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">フィールド<select className={inputClass+" mt-1"} value={draft.field} disabled={!!editing} onChange={e=>changeContext("field",e.target.value as ResearchField)}>{Object.entries(RESEARCH_FIELDS).map(([k,v])=><option key={k} value={k}>{v.label} / {v.fish}</option>)}</select></label>
            <label className="text-sm font-medium">集計対象<select className={inputClass+" mt-1"} value={draft.source} onChange={e=>changeContext("source",e.target.value as TripInput["source"])}>{Object.entries(sourceText).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
            <label className="text-sm font-medium">釣行日（日本時間）<input className={inputClass+" mt-1"} required type="date" min="2000-01-01" max={jstDate()} disabled={!!editing} value={draft.date} onChange={e=>changeContext("date",e.target.value)}/></label>
            <label className="text-sm font-medium">便<select className={inputClass+" mt-1"} value={draft.slot} disabled={!!editing} onChange={e=>changeContext("slot",e.target.value as ResearchSlot)}>{RESEARCH_SLOTS.map(x=><option key={x} value={x}>{SLOT_LABELS[x]}</option>)}</select></label>
          </div>
          {!editing&&existing&&<div className="rounded border border-teal-200 bg-foam p-3 text-sm"><p className="font-bold">この日付・便は記録済みです（{sourceText[existing.source]}）。</p><button className="mt-2 text-sm font-bold text-water underline" type="button" onClick={()=>edit(existing)}>保存済みの記録を編集する</button></div>}
          <ResearchCatchPicker key={draft.field+":"+draft.date+":"+draft.slot+":"+draft.source+":"+catchReload+":"+Number(!!editing)} items={matching} loading={catchLoading} error={catchError} field={draft.field} source={draft.source} disabled={busy||(!editing&&!!existing)} onReload={()=>setCatchReload(x=>x+1)} onApply={applyCatchSelection}/>
          <div className="grid gap-3 sm:grid-cols-2">
            {numberInput("count",draft.source==="captain"?"船中総釣果（匹）":"本人の総釣果（匹）",{max:10000,required:true})}{numberInput("personMinutes","実釣人分（合計・任意）",{max:144000})}
          </div>
          <PersonMinutesHelper key={draft.source+":"+draft.date+":"+draft.slot} source={draft.source} onApply={value=>set("personMinutes",String(value))}/>
          <p className="text-xs text-slate-600">実釣人分＝各人が実際に釣った分数の合計。移動・休憩を除き、釣果0匹の実釣時間も含めます。時間が不明なら空欄のままで構いません。</p>
          <div className="border-t border-teal-100 pt-3"><h3 className="font-bold">サイズ記録</h3><div className="mt-2 grid gap-3 sm:grid-cols-2">
            {numberInput("measuredCount","計測済みの匹数",{max:10000})}
            {numberInput("largeCount",RESEARCH_FIELDS[draft.field].largeCm+"cm以上の匹数",{max:10000})}
            {numberInput("maxSizeCm","最大サイズ（cm）",{step:0.1,max:500})}
          </div><p className="mt-2 text-xs text-slate-600">大型数と計測数は両方記録するか、両方未記録にしてください。計測した個体を母数にします。</p></div>
          <div className="border-t border-teal-100 pt-3"><button type="button" className={secondaryClass} aria-expanded={tideOpen} onClick={()=>setTideOpen(x=>!x)}>{tideOpen?"−":"＋"} 潮位別の内訳（任意）</button>
            {tideOpen&&<><div className="mt-3 grid gap-3 sm:grid-cols-2">{numberInput("risingCount","上げ潮の釣果数",{max:10000})}{numberInput("risingMinutes","上げ潮の実釣人分",{max:144000})}{numberInput("fallingCount","下げ潮の釣果数",{max:10000})}{numberInput("fallingMinutes","下げ潮の実釣人分",{max:144000})}</div><p className="mt-2 text-xs text-slate-600">潮位の上げ・下げの分類。合計を総数・実釣人分と一致させます。不明区間があれば全て空欄にし、無理に推測しないでください。</p><button type="button" className="mt-2 text-sm text-water underline" onClick={()=>setDraft(d=>({...d,risingCount:"",risingMinutes:"",fallingCount:"",fallingMinutes:""}))}>潮位別内訳を空欄にする</button></>}
          </div>
          <label className="flex items-start gap-2 rounded bg-foam p-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>実際の記録であり、自分が登録する権限を持っています。分析・評価の改善実験に使用することを確認しました。</span></label>
          <div className="flex flex-wrap gap-2"><button className={buttonClass} disabled={!ready||busy||!consent||(!editing&&!!existing)} type="submit">{editing?"訂正を保存":"釣行記録を保存"}</button>{editing&&<button type="button" className={secondaryClass} onClick={reset}>編集を取り消す</button>}</div>
        </form>
      </section>
    <section className={cardClass} id="research-history">
      <h2 className="text-xl font-black">釣行記録（{trips.length}件）</h2>
      {!trips.length&&<p className="mt-2 text-sm text-slate-600">記録がありません。実釣済みの釣行を追加してください。</p>}
      <div className="mt-3 divide-y divide-teal-100">{trips.map(t=><div key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-bold">{RESEARCH_FIELDS[t.field].label}・{t.date}・{SLOT_LABELS[t.slot]}</p><p className="text-sm text-slate-600">{sourceText[t.source]}：{t.count}匹 · 実釣人分 {t.personMinutes??"未記録"} · 計測 {t.measuredCount??"未記録"}</p></div><div className="flex gap-2"><button className={secondaryClass} disabled={busy||!ready} onClick={()=>edit(t)}>編集</button><button type="button" className={secondaryClass} disabled={busy||!ready} onClick={()=>{setReportId(t.id);document.getElementById("research-post")?.scrollIntoView({behavior:"smooth",block:"start"});}}>レポート作成</button><button className="rounded border border-rose-200 px-3 py-2 text-sm text-rose-700 disabled:opacity-40" disabled={busy||!ready} onClick={()=>remove(t)}>削除</button></div></div>)}</div>
    </section>
    </div>
    <details className={cardClass+" group"}>
      <summary className="cursor-pointer list-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="font-bold text-ink">昨対比較・研究</h2><p className="mt-1 text-xs text-slate-600">{ready&&analysis?("比較対象：前年 "+analysis.previous.trips+"件・今年 "+analysis.current.trips+"件"):"記録が蓄積されると比較分析できます。"}</p></div>
          <span className="text-sm font-bold text-water"><span className="group-open:hidden">分析を開く ＋</span><span className="hidden group-open:inline">閉じる −</span></span>
        </div>
      </summary>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">フィールド<select className={inputClass+" mt-1"} value={field} onChange={e=>setField(e.target.value as ResearchField)}>{Object.entries(RESEARCH_FIELDS).map(([k,v])=><option key={k} value={k}>{v.label} / {v.fish}</option>)}</select></label>
          <label className="text-sm font-medium">対象月<input className={inputClass+" mt-1"} type="month" min="2000-01" max={jstDate().slice(0,7)} value={month} onChange={e=>setMonth(e.target.value)}/></label>
          <label className="text-sm font-medium">集計対象<select className={inputClass+" mt-1"} value={source} onChange={e=>setSource(e.target.value as TripInput["source"])}>{Object.entries(sourceText).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
          <label className="text-sm font-medium">便<select className={inputClass+" mt-1"} value={slot} onChange={e=>setSlot(e.target.value as ResearchSlot|"all")}><option value="all">全便（構成差に注意）</option>{RESEARCH_SLOTS.map(x=><option key={x} value={x}>{SLOT_LABELS[x]}</option>)}</select></label>
        </div>
        {ready&&analysis?<>
          <p className="mt-3 text-xs text-slate-600">{analysis.periods.previous.start}〜{analysis.periods.previous.end} と {analysis.periods.current.start}〜{analysis.periods.current.end}（同じ日数、本人アカウントに登録された範囲のみ）</p>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {[["総釣果の変化",percent(analysis.observedChange)],["CPUEの変化",percent(analysis.cpueChange)],["潮位構成補正後",percent(analysis.adjustedChange)]].map(([k,v])=><div key={k} className="rounded-lg border border-teal-100 bg-foam p-3"><p className="text-xs text-slate-600">{k}</p><p className="mt-1 text-xl font-black text-water sm:text-2xl">{v}</p></div>)}
          </div>
          <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[300px] text-left text-sm"><thead><tr className="border-b border-teal-100"><th className="py-2">指標</th><th>前年</th><th>今年</th></tr></thead><tbody>
            {[
              ["記録釣行数",analysis.previous.trips,analysis.current.trips],["記録釣果（匹）",analysis.previous.trips?analysis.previous.count:"—",analysis.current.trips?analysis.current.count:"—"],
              ["実釣時間記録のある釣行",analysis.previous.effortTrips,analysis.current.effortTrips],
              ["CPUE（匹/人時）",numberText(analysis.previous.cpue,2),numberText(analysis.current.cpue,2)],
              ["潮位別内訳のある釣行",analysis.previous.tideTrips,analysis.current.tideTrips],
              ["計測数",analysis.previous.measured,analysis.current.measured],
              ["大型率（計測済みのみ）",analysis.previous.largeMeasuredRate===null?"—":(analysis.previous.largeMeasuredRate*100).toFixed(1)+"%",analysis.current.largeMeasuredRate===null?"—":(analysis.current.largeMeasuredRate*100).toFixed(1)+"%"],
              ["大型率の可能範囲",analysis.previous.largeLower===null?"—":(analysis.previous.largeLower*100).toFixed(1)+"〜"+((analysis.previous.largeUpper??0)*100).toFixed(1)+"%",analysis.current.largeLower===null?"—":(analysis.current.largeLower*100).toFixed(1)+"〜"+((analysis.current.largeUpper??0)*100).toFixed(1)+"%"],
              ["1釣行釣果の中央値",numberText(analysis.previous.medianCount),numberText(analysis.current.medianCount)],
              ["最大サイズ（cm）",numberText(analysis.previous.max),numberText(analysis.current.max)]
            ].map(([k,a,b])=><tr key={k} className="border-b border-teal-50"><th className="py-2 pr-2 text-xs font-medium">{k}</th><td className="py-2 pr-2">{a}</td><td className="py-2">{b}</td></tr>)}
          </tbody></table></div>
          {analysis.canAdjust&&analysis.rising&&analysis.falling&&<div className="mt-4 rounded border border-teal-100 p-3 text-sm"><h3 className="font-bold">条件内の効率差と構成差</h3><p className="mt-2">上げ潮：{numberText(analysis.rising.old,2)} → {numberText(analysis.rising.current,2)}匹/人時</p><p>下げ潮：{numberText(analysis.falling.old,2)} → {numberText(analysis.falling.current,2)}匹/人時</p><p>前年の潮位構成で補正：{numberText(analysis.adjusted,2)}匹/人時</p><p>条件内の差：{numberText(analysis.within,3)} ／ 構成の差：{numberText(analysis.composition,3)} 匹/人時</p></div>}
          <div className="mt-4 space-y-2">
            {analysis.findings.map(f=><div key={f.key} className="rounded-lg border-l-4 border-water bg-foam p-3"><p className="text-sm font-medium leading-relaxed">{f.text}</p><button type="button" className="mt-2 text-sm font-bold text-water underline" onClick={()=>setFindingKey(f.key)}>この分析を評価する</button></div>)}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-600">記述統計の探索結果です。釣果記録の完全性は未確認です。潮位は潮流と同一ではなく、他の条件・便・経験差を未調整です。大型率の可能範囲は未計測魚を全て小型／大型とした範囲で、信頼区間ではありません。</p>
          <form onSubmit={review} className="mt-4 space-y-3 border-t border-teal-100 pt-4">
            <h3 className="font-bold">船長・アングラーによる評価</h3>
            <label className="block text-sm">対象の発見<select className={inputClass+" mt-1"} required value={findingKey} onChange={e=>setFindingKey(e.target.value)}><option value="">選択してください</option>{analysis.findings.map(f=><option key={f.key} value={f.key}>{f.text}</option>)}</select></label>
            <fieldset className="space-y-2"><legend className="text-sm font-medium">評価</legend>{REVIEW_RATINGS.map(r=><label key={r} className="flex items-center gap-2 text-sm"><input name="research-rating" type="radio" value={r} checked={rating===r} onChange={()=>setRating(r)}/>{REVIEW_LABELS[r]}</label>)}</fieldset>
            <label className="block text-sm">検証メモ（任意・300字以内）<textarea className={inputClass+" mt-1"} rows={3} maxLength={300} value={note} onChange={e=>setNote(e.target.value)} placeholder="個人情報・秘密ポイント・座標は記入しないでください。"/></label>
            <button className={buttonClass} disabled={!ready||busy||!findingKey}>根拠と評価を保存</button>
          </form>
        </>:<p className="mt-4 rounded bg-foam p-3 text-sm text-slate-600">{ready?"対象月を確認してください。":"保存領域に接続してから比較を開始します。"}</p>}
    </details>
    <details className={cardClass+" group"}>
      <summary className="cursor-pointer list-none flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">分析評価ログ（{reviews.length}件）</h2><span className="text-sm font-bold text-water"><span className="group-open:hidden">開く ＋</span><span className="hidden group-open:inline">閉じる −</span></span></summary>
      <p className="mt-2 text-sm text-slate-600">評価と根拠は保存時点のスナップショットです。自動的にAIモデルを学習させたり外部送信することはありません。</p>
      <div className="mt-3 divide-y divide-teal-100">{reviews.map(r=><div key={r.id} className="space-y-2 py-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-bold">{REVIEW_LABELS[r.rating]??r.rating} <span className="text-xs font-normal text-slate-600">{r.createdAt?.slice(0,10)??""}</span></p><button className="text-sm text-rose-700 underline disabled:opacity-40" disabled={busy||!ready} onClick={()=>{if(window.confirm("この評価を削除しますか？"))void perform(async()=>{await removeResearchReview(userId,r.id);setMessage("評価を削除しました。");try{await reload();}catch(e){setReady(false);setError("削除済みですが再読み込みに失敗しました。 "+errText(e));}});}}>削除</button></div><p className="text-sm">{r.findingText}</p>{r.note&&<p className="text-xs text-slate-700">{r.note}</p>}</div>)}</div>
    </details>
  </main>;
}


function ResearchCatchPicker({items,loading,error,field,source,disabled,onReload,onApply}:{
  items:ResearchCatchCandidate[];loading:boolean;error:string;field:ResearchField;source:TripInput["source"];disabled:boolean;
  onReload:()=>void;onApply:(summary:ReturnType<typeof summarizeResearchSelection>,includeCount:boolean)=>void;
}){
  const [ids,setIds]=useState<string[]>([]);
  const [allRecorded,setAllRecorded]=useState(false);
  const summary=useMemo(()=>summarizeResearchSelection(items,ids,field),[items,ids,field]);
  const allSelected=items.length>0&&summary.count===items.length;
  function toggle(id:string){setIds(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);setAllRecorded(false);}
  const canApply=!disabled&&!loading&&!error&&summary.count>0;
  return <section className="rounded-lg border border-teal-200 bg-foam p-3 space-y-3">
    <div className="flex items-start justify-between gap-2"><div><h3 className="font-black text-ink">釣果ログから入力</h3><p className="mt-1 text-xs text-slate-600">選んだ日付の{RESEARCH_FIELDS[field].fish}を表示。便・ポイントは自動判定しません。</p></div><button type="button" disabled={loading||disabled} className="text-xs font-bold text-water underline disabled:opacity-40" onClick={onReload}>再取得</button></div>
    {loading?<p className="text-sm text-slate-600">釣果を読み込み中です。</p>:error?<p className="text-sm text-rose-700">釣果を取得できません。手入力でも保存できます。</p>:!items.length?<p className="text-sm text-slate-600">この条件に一致する釣果ログがありません。実数を下で入力してください。</p>:<>
      <div className="flex items-center justify-between gap-2"><p className="text-sm font-bold">{items.length}件の候補</p><button type="button" disabled={disabled} className="rounded border border-teal-200 bg-white px-3 py-2 text-xs font-bold text-water" onClick={()=>{setIds(allSelected?[]:items.map(item=>item.id));setAllRecorded(false);}}>{allSelected?"全選択を解除":"すべて選択"}</button></div>
      <div className="max-h-52 overflow-y-auto rounded border border-teal-100 bg-white divide-y divide-teal-50">{items.map(item=><label className="flex items-center gap-3 p-3 text-sm" key={item.id}><input type="checkbox" disabled={disabled} checked={ids.includes(item.id)} onChange={()=>toggle(item.id)} className="h-4 w-4"/><span className="flex-1"><span className="font-bold">{item.sizeCm!==null?item.sizeCm+"cm":"サイズ未記録"}</span><span className="ml-2 text-xs text-slate-600">{new Intl.DateTimeFormat("ja-JP",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Tokyo",hourCycle:"h23"}).format(new Date(item.caughtAt))}</span></span>{source==="captain"&&<span className="text-xs text-slate-500">{item.personal?"本人":"本人以外"}</span>}</label>)}</div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm font-bold text-water"><span>選択 {summary.count}件</span><span>計測 {summary.measuredCount}匹</span><span>最大 {summary.maxSizeCm===null?"—":summary.maxSizeCm+"cm"}</span></div>
      <p className="text-xs leading-relaxed text-slate-600">同じ便・集計対象の異なる個体だけを選んでください。写真を撮った魚だけの場合はサイズのみ反映し、総釣果数を手入力してください。</p>
      <button type="button" className={secondaryClass+" w-full"} disabled={!canApply||summary.measuredCount===0} onClick={()=>onApply(summary,false)}>選択した魚のサイズを反映（総数は手入力）</button>
      <label className="flex items-start gap-2 text-xs leading-relaxed"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={allRecorded} disabled={!canApply} onChange={e=>setAllRecorded(e.target.checked)}/><span>選んだ記録は{source==="captain"?"この便の船中":"この釣行の本人"}釣果の全数で、重複もありません。</span></label>
      <button type="button" className={buttonClass+" w-full text-sm"} disabled={!canApply||!allRecorded||summary.count>10000} onClick={()=>onApply(summary,true)}>匹数とサイズを反映</button>
    </>}
  </section>;
}
function PersonMinutesHelper({source,onApply}:{source:TripInput["source"];onApply:(value:number)=>void}){
  const [people,setPeople]=useState(source==="personal"?"1":"");
  const [minutes,setMinutes]=useState("");
  const total=calculatePersonMinutes(Number(people),Number(minutes));
  return <details className="rounded border border-teal-100 bg-white p-3"><summary className="cursor-pointer text-sm font-bold text-water">人数と時間から実釣人分を計算</summary>
    <div className="mt-3 grid grid-cols-2 gap-2"><label className="text-xs font-bold">実釣人数<input className={inputClass+" mt-1"} type="text" inputMode="numeric" value={people} disabled={source==="personal"} onChange={e=>setPeople(e.target.value)}/></label><label className="text-xs font-bold">1人あたり実釣分数<input className={inputClass+" mt-1"} type="text" inputMode="numeric" value={minutes} onChange={e=>setMinutes(e.target.value)} placeholder="180"/></label></div>
    <p className="mt-2 text-xs text-slate-600">全員が同じ時間だけ実釣した場合に使えます。時間が異なる場合は合計人分を直接入力してください。</p>
    <button type="button" disabled={total===null} className={secondaryClass+" mt-2 w-full text-sm"} onClick={()=>{if(total!==null)onApply(total);}}>{total===null?"実釣人分に反映":total+"人分を反映"}</button>
  </details>;
}
function ResearchPostCard({trip,userId,photos,loading,error,onClose}:{trip:StoredTrip;userId:string;photos:ResearchPhotoCandidate[];loading:boolean;error:string;onClose:()=>void}){
  const [scan,setScan]=useState<ReportScan|null>(null);
  const [scanPhoto,setScanPhoto]=useState<File|null>(null);
  const [scanVersion,setScanVersion]=useState("");
  const reportTrip=useMemo(()=>scan?{...trip,scanReport:scan}:trip,[scan,trip]);
  const canScan=trip.field==="mcl3"&&trip.source==="captain";
  function makeText(report:ReportScan|null=scan){
    const base=formatResearchPost(trip);
    if(!report)return base;
    const details=scanReportText(report);
    const lines=base.split("\n");
    if(report.fullCatch)lines[1]="船中総釣果："+report.total+"匹";
    if(details)lines.splice(2,0,details);
    return lines.join("\n");
  }
  const [text,setText]=useState(()=>formatResearchPost(trip));
  const [message,setMessage]=useState("");
  useEffect(()=>{document.getElementById("research-post")?.scrollIntoView({behavior:"smooth",block:"start"});},[]);
  async function copy(){try{await navigator.clipboard.writeText(text);setMessage("投稿文をコピーしました。SNSに貼り付けて編集できます。");}catch{setMessage("コピーできませんでした。投稿文を選択してコピーしてください。");}}
  return <section id="research-post" className={cardClass+" scroll-mt-24"}><div className="flex items-center justify-between gap-2"><h2 className="text-xl font-black">SNS用 釣果ダイジェスト</h2><button type="button" className="text-sm font-bold text-water underline" onClick={onClose}>閉じる</button></div>
    <p className="mt-2 text-xs text-slate-600">保存済みの実数から作成した投稿文です。必要に応じて編集してください。自動投稿は行いません。</p>
    {canScan&&<CatchScanPanel trip={trip} userId={userId} onSaved={(report,file,savedAt)=>{setScan(report);setScanPhoto(file);setScanVersion(savedAt);setText(makeText(report));}}/>}
    <textarea aria-label="SNS投稿文" rows={7} className={inputClass+" mt-3 text-sm leading-relaxed"} value={text} onChange={e=>{setText(e.target.value);setMessage("");}}/>
    <div className="mt-2 flex flex-wrap gap-2"><button type="button" disabled={!text.trim()} className={buttonClass} onClick={()=>void copy()}>投稿文をコピー</button><button type="button" className={secondaryClass} onClick={()=>{setText(makeText());setMessage("");}}>記録から作り直す</button></div>
    {message&&<p aria-live="polite" className="mt-2 text-sm text-water">{message}</p>}
    <TripReportImageEditor key={scanVersion} trip={reportTrip} userId={userId} photos={photos} loading={loading} error={error} scanPhoto={scanPhoto}/>
  </section>;
}

