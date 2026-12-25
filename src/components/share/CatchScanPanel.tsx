"use client";
import {useEffect,useState,useRef} from "react";
import {getFirebaseAuth} from "@/lib/firebase";
import {TAGS,SCAN_MAX_FISH,SCAN_MAX_IMAGE_BYTES,scanSummary,parseConfirmation,type ScanFish,type SavedScan,type ScanConfirmation,type ScanUsage,type Tag,type ReportScan} from "@/lib/catchScan";
import type {StoredTrip} from "@/lib/catchResearchStore";
type Status={configured:boolean;saved:SavedScan|null;used:number;dailyLimit:number;day:string;usd:number};
const control="rounded border border-teal-200 bg-white px-2 py-2 text-sm";
const button="rounded-lg border border-teal-700 px-3 py-2 text-sm font-bold text-teal-800 disabled:opacity-40";
const initial:ScanConfirmation={fish:[],anglers:null,fullCatch:false,uniqueTags:false,basis:"madai",scanId:null};
const emptyFish:ScanFish={species:"不明",tag:"不明",review:true};
const err=(e:unknown)=>e instanceof Error?e.message:"処理に失敗しました。";
async function preparePhoto(file:File):Promise<string>{
  if(file.size>20*1024*1024||!file.type.startsWith("image/"))throw new Error("20MB以内の写真を選んでください。");
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();
    await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(new Error("JPEG・PNG・WebPの写真をお試しください。"));img.src=url;});
    if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>60_000_000)throw new Error("写真を縮小してください。");
    const canvas=document.createElement("canvas"),ratio=Math.min(1,2048/Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width=Math.round(img.naturalWidth*ratio);canvas.height=Math.round(img.naturalHeight*ratio);
    const ctx=canvas.getContext("2d");if(!ctx)throw new Error("写真を準備できません。");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    // Re-encode; strip EXIF/GPS and send no file name, account or trip metadata to the AI.
    let data=canvas.toDataURL("image/jpeg",0.88);
    if(data.length>SCAN_MAX_IMAGE_BYTES*4/3)data=canvas.toDataURL("image/jpeg",0.70);
    if(data.length>SCAN_MAX_IMAGE_BYTES*4/3)throw new Error("写真を縮小してください。");
    return data;
  }finally{URL.revokeObjectURL(url);}
}
export function CatchScanPanel({trip,userId,onSaved}:{trip:StoredTrip;userId:string;onSaved:(report:ReportScan,file:File|null,savedAt:string)=>void}){
  const [status,setStatus]=useState<Status|null>(null),[notAllowed,setNotAllowed]=useState(false),[draft,setDraft]=useState<ScanConfirmation>(initial),[people,setPeople]=useState("");
  const [file,setFile]=useState<File|null>(null),[preview,setPreview]=useState(""),[usage,setUsage]=useState<ScanUsage|null>(null);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(""),[allowSend,setAllowSend]=useState(false),[checked,setChecked]=useState(false);
  const savedCallback=useRef(onSaved);savedCallback.current=onSaved;
  const active=useRef(true);
  const url="/api/catch-intelligence/scan?tripId="+encodeURIComponent(trip.id)+"&revision="+trip.revision;
  async function request(method:string,body?:unknown){
    const user=getFirebaseAuth().currentUser;if(user?.uid!==userId)throw new Error("再ログインしてください。");
    const token=await user.getIdToken();
    const response=await fetch(url,{method,cache:"no-store",headers:{Authorization:"Bearer "+token,...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});
    const value=await response.json();if(!response.ok)throw Object.assign(new Error(value.error??"接続できません。"),{status:response.status});return value;
  }
  function loadSaved(saved:SavedScan){
    const valid=parseConfirmation(saved);if(!valid)return;
    setDraft(valid);setPeople(valid.anglers===null?"":String(valid.anglers));setUsage(saved.usage??null);
    savedCallback.current(scanSummary(valid),null,saved.savedAt);
  }
  useEffect(()=>{
    active.current=true;let current=true;
    request("GET").then((s:Status)=>{if(current){setStatus(s);if(s.saved)loadSaved(s.saved);}}).catch(e=>{if(current){if(e?.status===403)setNotAllowed(true);else setError(err(e));}});
    return()=>{current=false;active.current=false;};
    // Parent keys this panel by the actual trip revision.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[url,userId]);
  useEffect(()=>{
    if(!file){setPreview("");return;}
    const src=URL.createObjectURL(file);setPreview(src);return()=>URL.revokeObjectURL(src);
  },[file]);
  const summary=scanSummary({...draft,anglers:people.trim()===""?null:Number(people)});
  const edit=(change:Partial<ScanConfirmation>)=>{setDraft(old=>({...old,...change}));setChecked(false);setMessage("");};
  const setFish=(i:number,change:Partial<ScanFish>)=>{edit({fish:draft.fish.map((f,j)=>j===i?{...f,...change}:f)});};
  async function run(){
    if(!file||!allowSend||busy||!status?.configured)return;
    if(draft.fish.length&&!window.confirm("現在の確認用下書きを新しいAI判定で置き換えますか？ 保存済みの結果は確定するまで変わりません。"))return;
    setBusy(true);setError("");setMessage("");
    try{
      const image=await preparePhoto(file);
      const value=await request("POST",{image});
      if(!active.current)return;
      setDraft(old=>({...old,fish:value.fish,scanId:value.scanId,fullCatch:false,uniqueTags:false}));setChecked(false);setUsage(value.usage??null);setMessage("AI判定が完了しました。写真と照合し、魚種・タグ・匹数を確認してください。");
    }catch(e){if(active.current)setError(err(e));}
    finally{
      if(active.current){try{setStatus(await request("GET"));}catch{}setBusy(false);}
    }
  }
  async function save(){
    if(!checked||busy)return;
    const input=parseConfirmation({...draft,fish:draft.fish.map(f=>({...f,review:false})),anglers:people.trim()===""?null:Number(people)});
    if(!input){setError("魚種・人数・集計範囲を確認してください。");return;}
    setBusy(true);setError("");setMessage("");
    try{
      const {saved}=await request("PATCH",input) as {saved:SavedScan};
      if(!active.current)return;
      setDraft(input);setChecked(false);setUsage(saved.usage);setStatus(s=>s?{...s,saved}:s);
      savedCallback.current(scanSummary(input),file,saved.savedAt);
      setMessage("確定結果を保存し、SNS投稿文・DATAテンプレートに反映しました。");
    }catch(e){if(active.current)setError(err(e));}finally{if(active.current)setBusy(false);}
  }
  if(notAllowed||(!status&&!error))return null;
  return <section className="my-4 rounded-xl border border-teal-200 bg-foam p-4 text-ink">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-black">AI CATCH SCAN</h3><span className="rounded bg-ink px-2 py-1 text-xs text-white">MCL3 実証実験</span></div>
    <p className="mt-2 text-sm">全体釣果写真から魚種・匹数・口のタグを読み取り、確認後にレポートへ反映します。</p>
    {!status&&<p className="mt-2 text-sm">利用設定を確認中…</p>}
    {status&&<p className="mt-2 text-xs text-slate-600">本日の解析 {status.used}/{status.dailyLimit}回（日本時間）／判明分の推定料金 ${status.usd.toFixed(4)} USD。失敗・使用量不明の呼び出しも回数に含みます。</p>}
    {status&&!status.configured&&<p className="mt-2 rounded bg-amber-50 p-2 text-sm text-amber-900">AI接続は準備中です（サーバーの専用APIキーが未設定）。人数の保存と手動仕分けは利用できます。</p>}
    <fieldset disabled={busy||!status} className="mt-3 space-y-3 disabled:opacity-60">
      <label className="block text-sm font-bold">全体釣果の写真<input className="mt-1 block w-full text-sm" type="file" accept="image/*" onChange={e=>{setFile(e.target.files?.[0]??null);setAllowSend(false);setMessage("");}}/></label>
      {preview&&<div className="overflow-hidden rounded-lg bg-slate-100">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={preview} alt="AIで解析する釣果写真" className="mx-auto max-h-80 object-contain"/></div>}
      <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={allowSend} onChange={e=>setAllowSend(e.target.checked)}/> AI解析のため写真をOpenAI APIへ送信することに同意します。GPS等のEXIFは除去します。顔・秘密のポイント等が写っていない写真を使用してください。写真はTSURILOGUEの解析用DBに保存しません。</label>
      <button type="button" className={button+" w-full"} disabled={!file||!allowSend||!status?.configured||status.used>=status.dailyLimit||busy} onClick={()=>void run()}>{busy?"処理中…":"写真をAI解析（1回）"}</button>
      {usage&&<p className="text-xs text-slate-600">今回の推定API料金：${usage.usd.toFixed(4)} USD（入力 {usage.input} / キャッシュ {usage.cached} / 出力 {usage.output} tokens）</p>}
      <label className="block text-sm font-bold">実釣人数（釣果0匹の方を含む・任意）<input className={control+" mt-1 w-full"} type="number" inputMode="numeric" min={1} max={1000} step={1} value={people} onChange={e=>{setPeople(e.target.value);setChecked(false);}} placeholder="未記録"/></label>
      <div className="flex flex-wrap gap-2 text-sm">{summary.species.map(s=><span key={s.name} className="rounded bg-white px-2 py-1">{s.name} <b>{s.count}匹</b></span>)}<span className="font-black">写真内 合計 {summary.total}匹</span></div>
      {draft.fish.length>0&&<div className="max-h-[480px] space-y-1 overflow-auto rounded bg-white p-2">
        {draft.fish.map((fish,i)=><div key={i} className="grid grid-cols-[24px_minmax(0,1fr)_88px_32px] items-center gap-1 border-b border-slate-100 pb-1">
          <span className="text-xs">{i+1}{fish.review?"*":""}</span>
          <input aria-label={i+1+"匹目の魚種"} className={control+" min-w-0 w-full"} maxLength={24} value={fish.species} onChange={e=>setFish(i,{species:e.target.value})}/>
          <select aria-label={i+1+"匹目のタグ"} className={control+" min-w-0"} value={fish.tag} onChange={e=>setFish(i,{tag:e.target.value as Tag})}>{TAGS.map(t=><option key={t}>{t}</option>)}</select>
          <button type="button" className="p-2 text-rose-700" aria-label={i+1+"匹目を削除"} onClick={()=>edit({fish:draft.fish.filter((_,j)=>i!==j)})}>×</button>
        </div>)}
        <p className="text-xs text-slate-600">* AIが要確認と判断した魚。すべての行を写真と照合してください。</p>
      </div>}
      <button type="button" className={button} disabled={draft.fish.length>=SCAN_MAX_FISH} onClick={()=>edit({fish:[...draft.fish,{...emptyFish}]})}>＋ 魚を追加</button>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" disabled={!draft.fish.length} checked={draft.fullCatch} onChange={e=>edit({fullCatch:e.target.checked})}/> この内訳は、この便の全釣果（リリース分も含む）と一致しています。未撮影の魚がある場合は追加してから確認してください。</label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={draft.uniqueTags} onChange={e=>edit({uniqueTags:e.target.checked})}/> タグ1色が釣り人1人に対応しており、色を共用していません。</label>
      <label className="block text-sm">竿頭の集計対象<select className={control+" ml-2"} value={draft.basis} onChange={e=>edit({basis:e.target.value as ScanConfirmation["basis"]})}><option value="madai">マダイのみ</option><option value="all">全魚種</option></select></label>
      {summary.leader?<p className="rounded bg-white p-3 text-sm font-bold">竿頭候補（{summary.leader.basis}）：{summary.leader.tags.join("・")} {summary.leader.count}匹{summary.leader.tags.length>1?"（同率）":""}</p>:<p className="text-xs text-slate-600">竿頭の確定には全釣果・全個体のタグ・実釣人数・一人一色の確認が必要です。魚種やタグ不明、共用色がある場合は確定しません。</p>}
      {(summary.total>0)&&<p className="text-xs text-slate-600">従来の実釣記録 {trip.count}匹は変更しません。全釣果を確認した場合のみレポートの船中総釣果を更新します。</p>}
      <label className="flex items-start gap-2 text-sm font-bold"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> 船長として魚種・匹数・タグ・集計範囲・人数を確認しました。</label>
      <button type="button" className="w-full rounded-lg bg-water px-4 py-3 font-bold text-white disabled:opacity-40" disabled={!checked||busy} onClick={()=>void save()}>確認して釣行に保存・レポートへ反映</button>
    </fieldset>
    {error&&<p role="alert" className="mt-2 text-sm text-rose-800">{error}</p>}
    {message&&<p aria-live="polite" className="mt-2 text-sm font-bold text-water">{message}</p>}
  </section>;
}
