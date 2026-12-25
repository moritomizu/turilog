"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { getFirebaseAuth } from "@/lib/firebase";
import { MAX_REPORT_PHOTO_BYTES, REPORT_IMAGE_TYPES, photosForTrip, reportMetricOptions, defaultReportMetricIds, reportAnglerCount, MAX_REPORT_ANGLERS, MAX_REPORT_METRICS, type ReportMetricId, type ResearchPhotoCandidate, type ReportTemplate, type ReportFormat, type ReportFit, type ReportTrip } from "@/lib/catchResearchPhoto";
import { renderTripReport } from "@/lib/catchResearchImage";

type Choice={kind:"existing";id:string;serial:number}|{kind:"local";file:File;serial:number}|{kind:"none";serial:number};
type Loaded={serial:number;blob:Blob|null};
type Output={key:string;blob:Blob;url:string};
const templates = [{value:"simple",label:"SIMPLE",description:"写真を主役に"},{value:"catch",label:"CATCH",description:"総釣果・最大サイズ"},{value:"data",label:"DATA",description:"表示データを選択"}] as const;
const formats = [{value:"feed",label:"縦長 4:5"},{value:"square",label:"正方形 1:1"},{value:"story",label:"ストーリー 9:16"}] as const;
const option=(selected:boolean)=>"rounded-lg border px-3 py-2 min-h-[44px] text-sm font-bold "+(selected?"border-teal-700 bg-teal-50 text-teal-900 ring-1 ring-teal-700":"border-slate-200 bg-white text-slate-700");
const action="rounded-lg border border-teal-700 px-3 py-3 text-sm font-bold text-teal-800";
export function TripReportImageEditor({trip,userId,photos,loading,error,scanPhoto}:{trip:ReportTrip;userId:string;photos:ResearchPhotoCandidate[];loading:boolean;error:string;scanPhoto?:File|null}){
  const matching=useMemo(()=>photosForTrip(photos,trip),[photos,trip]);
  const serial=useRef(0),input=useRef<HTMLInputElement>(null);
  const [choice,setChoice]=useState<Choice|null>(()=>scanPhoto?{kind:"local",file:scanPhoto,serial:++serial.current}:null);
  const [loaded,setLoaded]=useState<Loaded|null>(null);
  const [template,setTemplate]=useState<ReportTemplate>(scanPhoto||trip.scanReport?.species.length?"data":"catch");
  const [format,setFormat]=useState<ReportFormat>("feed");
  const [fit,setFit]=useState<ReportFit>(scanPhoto?"contain":"cover");
  const [metricIds,setMetricIds]=useState<ReportMetricId[]>(()=>trip.scanReport?.species.length?["total",...trip.scanReport.species.slice(0,2).map(s=>("species:"+s.name) as ReportMetricId),...(trip.scanReport.leader?["leader" as const]:[])]:defaultReportMetricIds(trip));
  const [anglerInput,setAnglerInput]=useState(trip.scanReport?.anglers==null?"":String(trip.scanReport.anglers));
  const anglerCount=trip.source==="captain"?reportAnglerCount(anglerInput):null;
  const invalidAnglers=anglerInput.trim()!==""&&anglerCount===null;
  const availableMetrics=useMemo(()=>reportMetricOptions(trip,anglerCount),[trip,anglerCount]);
  const [output,setOutput]=useState<Output|null>(null);
  const [photoError,setPhotoError]=useState("");
  const [renderError,setRenderError]=useState("");
  const [shareError,setShareError]=useState("");
  const [more,setMore]=useState(false);
  const key=choice?choice.serial+":"+template+":"+format+":"+fit+":"+metricIds.join(",")+":"+String(anglerCount):"";
  const current=output?.key===key?output:null;
  const ready=choice!==null&&loaded?.serial===choice.serial;
  const filename="tsurilogue-"+trip.field+"-"+trip.date+"-"+trip.slot+"-"+template+"-"+format+".png";
  useEffect(()=>{
    if(!choice)return;
    let active=true;const controller=new AbortController();
    setPhotoError("");setLoaded(null);
    (async()=>{
      let blob:Blob|null=null;
      if(choice.kind==="local")blob=choice.file;
      if(choice.kind==="existing"){
        const user=getFirebaseAuth().currentUser;
        if(user?.uid!==userId)throw new Error("再ログインしてください。");
        const token=await user.getIdToken();
        if(controller.signal.aborted)return;
        const response=await fetch("/api/catch-intelligence/photo?catchId="+encodeURIComponent(choice.id),{headers:{Authorization:"Bearer "+token},signal:controller.signal,cache:"no-store"});
        if(!response.ok)throw new Error("写真を取得できません。端末にある写真を選択してください。");
        blob=await response.blob();
      }
      if(blob&&(blob.size>MAX_REPORT_PHOTO_BYTES||!REPORT_IMAGE_TYPES.includes(blob.type)))throw new Error("20MB以内のJPEG・PNGなどの画像を選んでください。");
      if(active)setLoaded({serial:choice.serial,blob});
    })().catch(e=>{if(active)setPhotoError(e instanceof Error?e.message:"写真を読み込めません。");});
    return()=>{active=false;controller.abort();};
  },[choice,userId]);
  useEffect(()=>{
    if(!ready||!loaded)return;
    let active=true,url="";
    setRenderError("");setShareError("");setOutput(null);
    renderTripReport(trip,loaded.blob,template,format,fit,metricIds,anglerCount).then(blob=>{
      if(!active)return;
      url=URL.createObjectURL(blob);setOutput({key,blob,url});
    }).catch(e=>{if(active)setRenderError(e instanceof Error?e.message:"画像を作成できません。");});
    return()=>{active=false;if(url)URL.revokeObjectURL(url);};
  },[ready,loaded,trip,template,format,fit,metricIds,anglerCount,key]);
  function updateAnglers(raw:string){
    setAnglerInput(raw);
    if(reportAnglerCount(raw)===null){
      setMetricIds(old=>{
        const kept=old.filter(id=>id!=="perAngler"&&id!=="anglers");
        return kept.length?kept:["total"];
      });
    }
  }
  function toggleMetric(id:ReportMetricId){
    setMetricIds(old=>old.includes(id)?(old.length>1?old.filter(x=>x!==id):old):(old.length<MAX_REPORT_METRICS?[...old,id]:old));
  }
  function choose(c:Choice){setPhotoError("");setRenderError("");setShareError("");setChoice(c);}
  function local(file:File|undefined){
    if(!file)return;
    choose({kind:"local",file,serial:++serial.current});
    if(input.current)input.current.value="";
  }
  async function share(){
    if(!current)return;
    const file=new File([current.blob],filename,{type:"image/png"});
    try{
      if(!navigator.canShare?.({files:[file]})||!navigator.share){setShareError("この端末では画像共有が使えません。PNG画像を保存してください。");return;}
      await navigator.share({files:[file]});
    }catch(e){if(!(e instanceof DOMException&&e.name==="AbortError"))setShareError("共有できませんでした。PNG画像を保存してください。");}
  }
  return <div className="mt-6 border-t border-teal-100 pt-5">
    <h3 className="text-lg font-black text-ink">釣果ダイジェスト画像</h3>
    <p className="mt-1 text-sm text-slate-600">その日の象徴となる1枚を選びます。1匹ごとの釣果記録・集計値は変更しません。</p>
    <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <div>
          <p className="font-bold text-sm">代表写真</p>
          <p className="mt-1 text-xs text-slate-600">同日・対象魚種の釣果写真（記録サイズ順）。便や釣行が一致する写真を選択してください。</p>
          {loading?<p className="my-2 text-sm text-slate-600">釣果写真を確認中…</p>:error?<p className="my-2 text-sm text-rose-700">釣果写真を取得できません。端末から選択できます。</p>:matching.length===0?<p className="my-2 text-sm text-slate-600">該当する釣果写真はありません。</p>:<div className="mt-2 grid grid-cols-3 gap-2">
            {matching.slice(0,more?undefined:9).map(p=><button type="button" key={p.id} aria-pressed={choice?.kind==="existing"&&choice.id===p.id} onClick={()=>choose({kind:"existing",id:p.id,serial:++serial.current})} className={"min-w-0 overflow-hidden rounded-lg border text-left "+(choice?.kind==="existing"&&choice.id===p.id?"border-teal-700 ring-2 ring-teal-700":"border-slate-200")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} loading="lazy" referrerPolicy="no-referrer" alt={p.sizeCm===null?"同日の釣果写真":p.sizeCm+"cmの釣果写真"} className="aspect-square w-full bg-slate-100 object-cover"/>
              <span className="block px-1.5 py-2 text-xs font-bold">{p.sizeCm===null?"未計測":p.sizeCm+" cm"}</span>
            </button>)}
          </div>}
          {matching.length>9&&<button type="button" className="mt-2 text-sm font-bold text-teal-800 underline" onClick={()=>setMore(!more)}>{more?"閉じる":"さらに表示（"+matching.length+"枚）"}</button>}
          <div className="mt-3 flex flex-wrap gap-2">
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif" className="sr-only" onChange={e=>local(e.target.files?.[0])} aria-label="端末から代表写真を選択"/>
            <button type="button" className={option(choice?.kind==="local")} onClick={()=>input.current?.click()}>端末から写真を選ぶ</button>
            <button type="button" className={option(choice?.kind==="none")} onClick={()=>{setTemplate("data");choose({kind:"none",serial:++serial.current});}}>写真なし・データのみ</button>
          </div>
          {choice?.kind==="local"&&<p className="mt-2 break-all text-xs text-slate-600">選択中：{choice.file.name}（画像作成は端末内で処理）</p>}
          {photoError&&<p role="alert" className="mt-2 text-sm text-rose-700">{photoError}</p>}
        </div>
        <div><p className="text-sm font-bold">テンプレート</p><div className="mt-2 grid grid-cols-3 gap-2">
          {templates.map(t=><button type="button" key={t.value} disabled={choice?.kind==="none"&&t.value!=="data"} aria-pressed={template===t.value} className={option(template===t.value)+" disabled:opacity-40"} onClick={()=>setTemplate(t.value)}>{t.label}<span className="mt-1 block text-[10px] font-normal">{t.description}</span></button>)}
        </div></div>
        {template==="data"&&<fieldset className="rounded-lg border border-slate-200 bg-white p-3">
          <legend className="px-1 text-sm font-bold">表示するデータ（1〜4項目）</legend>
          {trip.source==="captain"&&<div className="mb-3 rounded-lg bg-foam p-3">
            <label className="block text-sm font-bold" htmlFor="report-angler-count">実際に釣りをした人数（名）</label>
            <input id="report-angler-count" type="number" min={1} max={MAX_REPORT_ANGLERS} step={1} inputMode="numeric" value={anglerInput} aria-invalid={invalidAnglers} aria-describedby="report-angler-hint" placeholder="例：6" className="mt-2 w-full rounded border border-teal-200 bg-white px-3 py-2 text-sm text-ink" onChange={e=>updateAnglers(e.target.value)}/>
            <p id="report-angler-hint" className="mt-1.5 text-xs leading-relaxed text-slate-600">船中総釣果に含まれる実釣者全員の人数（釣果0匹の方も含む）。1人あたり＝船中総釣果 ÷ 人数。{trip.scanReport?"AI CATCH SCANで保存された人数を初期表示しています。ここでの変更は画像作成用です。":"今回の画像作成用で、入力した人数は記録には保存されません。"}</p>
            {invalidAnglers&&<p role="alert" className="mt-1 text-xs text-rose-700">1〜{MAX_REPORT_ANGLERS}の整数で入力してください。</p>}
          </div>}
          <div className="grid gap-2 sm:grid-cols-2">
            {availableMetrics.map(m=><label key={m.id} className={"flex min-h-[44px] items-center gap-2 rounded-md border px-3 py-2 text-sm "+(metricIds.includes(m.id)?"border-teal-500 bg-teal-50":"border-slate-200")}>
              <input type="checkbox" className="h-4 w-4 accent-teal-700" checked={metricIds.includes(m.id)} disabled={metricIds.includes(m.id)?metricIds.length===1:metricIds.length>=MAX_REPORT_METRICS} onChange={()=>toggleMetric(m.id)}/>
              <span className="min-w-0"><span className="block font-medium">{m.label}</span><span className="text-xs text-slate-600">{m.value} {m.unit}</span></span>
            </label>)}
            {trip.source==="captain"&&anglerCount===null&&["1人あたり","釣り人数"].map(label=><div key={label} className="flex min-h-[44px] items-center gap-2 rounded-md border border-slate-100 bg-slate-50 px-3 py-2 text-sm text-slate-500"><input type="checkbox" disabled aria-label={label}/><span><span className="block">{label}</span><span className="text-xs">人数入力で選択可能</span></span></div>)}
          </div>
          <p className="mt-2 text-xs text-slate-600">記録済み・入力済みの項目のみ選べます。最大サイズは計測記録内の値です。</p>
        </fieldset>}
        <div><p className="text-sm font-bold">画像サイズ</p><div className="mt-2 grid grid-cols-3 gap-2">{formats.map(f=><button type="button" key={f.value} aria-pressed={format===f.value} className={option(format===f.value)} onClick={()=>setFormat(f.value)}>{f.label}</button>)}</div></div>
        {choice?.kind!=="none"&&<div><p className="text-sm font-bold">写真の表示</p><div className="mt-2 grid grid-cols-2 gap-2"><button type="button" aria-pressed={fit==="cover"} className={option(fit==="cover")} onClick={()=>setFit("cover")}>全面背景<span className="mt-1 block text-xs font-normal">写真に文字を重ねる</span></button><button type="button" aria-pressed={fit==="contain"} className={option(fit==="contain")} onClick={()=>setFit("contain")}>写真全体<span className="mt-1 block text-xs font-normal">集合写真・見切れ防止</span></button></div><p className="mt-2 text-xs text-slate-600">全面背景では画像サイズに合わせて写真がトリミングされます。</p></div>}
      </div>
      <div className="min-w-0">
        <p className="mb-2 text-sm font-bold">完成プレビュー</p>
        <div className="flex min-h-48 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 p-3">
          {current ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={current.url} alt="釣果ダイジェスト画像の完成プレビュー" className="max-h-[640px] w-auto max-w-full rounded shadow-sm"/>
          ):<p aria-live="polite" className="p-4 text-center text-sm text-slate-600">{photoError||renderError||(!choice?"代表写真またはデータのみを選択すると、ここに画像が表示されます。":!ready?"写真を読み込み中…":"画像を生成中…")}</p>}
        </div>
        {current&&<div className="mt-3 flex flex-wrap gap-2">
          <a href={current.url} download={filename} className="rounded-lg bg-teal-800 px-4 py-3 text-sm font-bold text-white">PNG画像を保存</a>
          <button type="button" className={action} onClick={()=>void share()}>画像を共有</button>
        </div>}
        {shareError&&<p role="alert" className="mt-2 text-sm text-rose-700">{shareError}</p>}
        <p className="mt-3 text-xs leading-relaxed text-slate-600">画像は自動公開されません。写真に写った位置情報・お客様の顔・共有の許可を確認してください。元の写真は変更しません。この画面を閉じると画像の選択はリセットされます。</p>
      </div>
    </div>
  </div>;
}

