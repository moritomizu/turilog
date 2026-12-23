"use client";
import { RESEARCH_FIELDS, SLOT_LABELS, type TripInput } from "./catchResearch";
import { REPORT_FORMATS, fitPhoto, reportMetrics, type ReportFormat, type ReportTemplate, type ReportFit } from "./catchResearchPhoto";

const font='system-ui, -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif';
const numberFont='"Helvetica Neue Condensed Bold", "HelveticaNeue-CondensedBold", "Arial Narrow", "Bebas Neue", '+font;

function loadImage(src:string):Promise<HTMLImageElement> {
  return new Promise((resolve,reject)=>{
    const img=new Image();
    const timeout=setTimeout(()=>{img.onload=null;img.onerror=null;img.src="";reject(new Error("写真の読み込みがタイムアウトしました。"));},15000);
    img.onload=()=>{clearTimeout(timeout);resolve(img);};
    img.onerror=()=>{clearTimeout(timeout);reject(new Error("写真を読み込めません。JPEGまたはPNGをお試しください。"));};
    img.src=src;
  });
}
export async function renderTripReport(trip:TripInput, photo:Blob|null, template:ReportTemplate, format:ReportFormat, fit:ReportFit):Promise<Blob>{
  if(!photo && template!=="data") throw new Error("代表写真を選択してください。");
  const {width:w,height:h}=REPORT_FORMATS[format], c=document.createElement("canvas");
  c.width=w;c.height=h;
  const ctx=c.getContext("2d");
  if(!ctx) throw new Error("画像を作成できません。");
  const field=RESEARCH_FIELDS[trip.field],m=reportMetrics(trip,field.largeCm);
  const pad=56;
  const gradient=ctx.createLinearGradient(0,0,w,h);
  gradient.addColorStop(0,"#082f49");gradient.addColorStop(1,"#0f766e");
  ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
  ctx.textBaseline="top";
  function txt(value:string,x:number,y:number,size:number,maxWidth:number,color="#fff",weight=700, numeric=false){
    const f=numeric?numberFont:font;
    ctx!.font=weight+" "+size+"px "+f;
    while(ctx!.measureText(value).width>maxWidth && size>18){size-=2;ctx!.font=weight+" "+size+"px "+f;}
    ctx!.fillStyle=color;ctx!.fillText(value,x,y,maxWidth);
  }
  const accent="#bef7e8",soft="#d5f2f0";
  const footer=template==="simple"?250:template==="catch"?350:455;
  const photoHeight=photo?h-footer-154:0;
  txt("CATCH INTELLIGENCE",pad,30,28,w-2*pad,accent,900,true);
  txt(field.label+"  /  "+field.fish,pad,69,52,w-2*pad,"#fff",900);
  if(photo){
    const src=URL.createObjectURL(photo);
    try{
      const img=await loadImage(src);
      if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>60000000) throw new Error("画像の解像度が大きすぎます。縮小した画像をお試しください。");
      const ph=photoHeight,rect=fitPhoto(img.naturalWidth,img.naturalHeight,w,ph,fit);
      ctx.fillStyle="#102b3b";ctx.fillRect(0,154,w,ph);
      ctx.save();ctx.beginPath();ctx.rect(0,154,w,ph);ctx.clip();
      ctx.drawImage(img,rect.x,154+rect.y,rect.width,rect.height);ctx.restore();
    }finally{URL.revokeObjectURL(src);}
  }
  const start=photo?154+photoHeight: (format==="story"?400:format==="feed"?270:220);
  ctx.fillStyle=accent;ctx.fillRect(pad,start+24,70,5);
  txt(trip.date.replaceAll("-",".")+"  /  "+SLOT_LABELS[trip.slot]+"  /  "+(trip.source==="captain"?"船中記録":"本人記録"),pad,start+44,30,w-2*pad,soft,700);
  if(template==="simple"){
    txt("釣果ダイジェスト",pad,start+100,57,w-2*pad,"#fff",900);
  }else{
    const metricY=start+100,colWidth=(w-2*pad-40)/2;
    const metric=(label:string,value:string,unit:string,x:number,y:number,large:boolean)=>{
      txt(label,x,y,28,colWidth,soft,700);
      const size=large?92:58;
      txt(value+" "+unit,x,y+41,size,colWidth,"#fff",900,true);
    };
    metric(m.totalLabel,m.total,"匹",pad,metricY,true);
    if(m.max!==null)metric("記録上の最大",m.max,"cm",pad+colWidth+40,metricY,true);
    else if(template==="data")txt("最大サイズ 未記録",pad+colWidth+40,metricY+48,30,colWidth,soft);
    if(template==="data"){
      const secondaryY=metricY+(photo?145:205);
      if(m.large)metric(m.large.label,m.large.value,m.large.unit,pad,secondaryY,false);
      else txt("大型数・計測数 未記録",pad,secondaryY+35,25,colWidth,soft);
      if(m.cpue)metric(m.cpue.label,m.cpue.value,m.cpue.unit,pad+colWidth+40,secondaryY,false);
      else txt("実釣人分 未記録",pad+colWidth+40,secondaryY+35,25,colWidth,soft);
      if(!photo)txt("実釣記録に基づく集計",pad,secondaryY+155,37,w-2*pad,accent);
    }
  }
  const logoY=h-74;
  ctx.fillStyle="rgba(255,255,255,.35)";ctx.fillRect(pad,logoY-19,w-2*pad,1);
  let logoDrawn=false;
  try{
    const logo=await loadImage("/icons/trlg-logo.png");
    const lc=document.createElement("canvas");lc.width=logo.naturalWidth;lc.height=logo.naturalHeight;
    const lx=lc.getContext("2d");
    if(lx&&lc.width&&lc.height){
      lx.drawImage(logo,0,0);lx.globalCompositeOperation="source-in";lx.fillStyle="#fff";lx.fillRect(0,0,lc.width,lc.height);
      ctx.drawImage(lc,pad,logoY,135,135*lc.height/lc.width);logoDrawn=true;
    }
  }catch{/* branded text fallback */}
  if(!logoDrawn)txt("TSURILOGUE",pad,logoY+12,29,275,"#fff",900);
  txt("tsurilogue.com",w-310,logoY+15,28,254,soft,700);
  return new Promise((resolve,reject)=>c.toBlob(blob=>blob?resolve(blob):reject(new Error("PNGを作成できません。")),"image/png"));
}
