"use client";
import { RESEARCH_FIELDS, SLOT_LABELS } from "./catchResearch";
import { REPORT_FORMATS, fitPhoto, reportDisplayMetrics, reportLayout, type ReportFormat, type ReportTemplate, type ReportFit, type ReportMetricId, type ReportTrip } from "./catchResearchPhoto";

const font='system-ui, -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif';
const numberFont='"Helvetica Neue Condensed Bold", "HelveticaNeue-CondensedBold", "Arial Narrow", "Bebas Neue", '+font;
const ink="#101d1e",white="#ffffff",soft="#dce8e5",accent="#b7e4d8";

function loadImage(src:string):Promise<HTMLImageElement> {
  return new Promise((resolve,reject)=>{
    const img=new Image();
    const timeout=setTimeout(()=>{img.onload=null;img.onerror=null;img.src="";reject(new Error("写真の読み込みがタイムアウトしました。"));},15000);
    img.onload=()=>{clearTimeout(timeout);resolve(img);};
    img.onerror=()=>{clearTimeout(timeout);reject(new Error("写真を読み込めません。JPEGまたはPNGをお試しください。"));};
    img.src=src;
  });
}
export async function renderTripReport(trip:ReportTrip, photo:Blob|null, template:ReportTemplate, format:ReportFormat, fit:ReportFit, selected:readonly ReportMetricId[], anglerCount:number|null=null):Promise<Blob>{
  if(!photo && template!=="data") throw new Error("代表写真を選択してください。");
  const {width:w,height:h}=REPORT_FORMATS[format], c=document.createElement("canvas");
  c.width=w;c.height=h;
  const ctx=c.getContext("2d");
  if(!ctx) throw new Error("画像を作成できません。");
  const field=RESEARCH_FIELDS[trip.field],metrics=reportDisplayMetrics(trip,template,selected,anglerCount);
  const layout=reportLayout(h,metrics.length,!!photo);
  const {top,headerBottom,logoTop,statsTop,rowHeight,photoBottom}=layout;
  const pad=62, inner=w-pad*2;
  const background=ctx.createLinearGradient(0,0,w,h);
  background.addColorStop(0,"#111c1e");background.addColorStop(1,"#213332");
  ctx.fillStyle=background;ctx.fillRect(0,0,w,h);
  function text(value:string,x:number,y:number,size:number,maxWidth:number,color=white,weight=700,numeric=false){
    const f=numeric?numberFont:font;
    ctx!.font=weight+" "+size+"px "+f;
    while(ctx!.measureText(value).width>maxWidth&&size>16){size-=2;ctx!.font=weight+" "+size+"px "+f;}
    ctx!.textBaseline="top";ctx!.fillStyle=color;ctx!.fillText(value,x,y,maxWidth);
  }
  function drawPhoto(img:HTMLImageElement,x:number,y:number,width:number,height:number,mode:ReportFit){
    const r=fitPhoto(img.naturalWidth,img.naturalHeight,width,height,mode);
    ctx!.save();ctx!.beginPath();ctx!.rect(x,y,width,height);ctx!.clip();
    ctx!.drawImage(img,x+r.x,y+r.y,r.width,r.height);ctx!.restore();
  }
  if(photo){
    const src=URL.createObjectURL(photo);
    try{
      const img=await loadImage(src);
      if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>60000000) throw new Error("画像の解像度が大きすぎます。縮小した画像をお試しください。");
      if(fit==="cover"){
        drawPhoto(img,0,0,w,h,"cover");
        // Separate localized scrims keep the central subject bright, with readable text in any lighting.
        const head=ctx.createLinearGradient(0,0,0,Math.min(h*.43,headerBottom+140));
        head.addColorStop(0,"rgba(5,15,17,0.82)");head.addColorStop(.58,"rgba(5,15,17,0.6)");head.addColorStop(1,"rgba(5,15,17,0)");
        ctx.fillStyle=head;ctx.fillRect(0,0,w,Math.min(h*.43,headerBottom+140));
        const fadeStart=Math.max(headerBottom,photoBottom-150);
        const tail=ctx.createLinearGradient(0,fadeStart,0,h);
        tail.addColorStop(0,"rgba(5,15,17,0)");tail.addColorStop(.32,"rgba(5,15,17,0.67)");tail.addColorStop(.75,"rgba(5,15,17,0.88)");tail.addColorStop(1,"rgba(5,15,17,0.97)");
        ctx.fillStyle=tail;ctx.fillRect(0,fadeStart,w,h-fadeStart);
      }else{
        // No crop: even wide group catches are displayed completely, in a dark editorial frame.
        const y=headerBottom+8,ph=Math.max(1,photoBottom-y);
        ctx.fillStyle=ink;ctx.fillRect(0,y,w,ph);
        drawPhoto(img,0,y,w,ph,"contain");
      }
    }finally{URL.revokeObjectURL(src);}
  }
  // The actual boat name is visually dominant; fish species is deliberately secondary.
  ctx.fillStyle=accent;ctx.fillRect(pad,top+2,45,5);
  text(trip.source==="captain"?"船名":"フィールド",pad,top+14,25,inner,soft,700);
  text(field.label,pad,top+49,83,inner,white,900,true);
  text(trip.date.replaceAll("-",".")+"  /  "+SLOT_LABELS[trip.slot]+"  /  "+(trip.scanReport?.fullCatch?"全魚種":field.fish),pad,top+146,27,inner,soft,600);
  if(metrics.length){
    const gap=54,cols=metrics.length===1?1:2,cw=(inner-(cols-1)*gap)/cols;
    for(let i=0;i<metrics.length;i++){
      const m=metrics[i],row=Math.floor(i/2),col=i%2;
      const x=pad+col*(cw+gap),y=statsTop+row*rowHeight;
      // A thin separator disciplines a multi-metric grid without a solid colored banner.
      ctx.fillStyle="rgba(255,255,255,0.38)";ctx.fillRect(x,y,Math.min(cw,72),2);
      text(m.label,x,y+10,29,cw,soft,700);
      const size=photo?(metrics.length===1?108:89):(metrics.length===1?142:110);
      let numberSize=size,unitSize=photo?37:43;
      ctx.font="900 "+numberSize+"px "+numberFont;
      ctx.textBaseline="top";
      ctx.font="700 "+unitSize+"px "+font;
      const unitWidth=ctx.measureText(m.unit).width;
      ctx.font="900 "+numberSize+"px "+numberFont;
      while(ctx.measureText(m.value).width+unitWidth+14>cw&&numberSize>24){
        numberSize-=2;ctx.font="900 "+numberSize+"px "+numberFont;
      }
      const numberWidth=ctx.measureText(m.value).width;
      text(m.value,x,y+43,numberSize,cw,white,900,true);
      text(m.unit,x+numberWidth+12,y+43+Math.max(0,numberSize-unitSize-5),unitSize,Math.max(1,cw-numberWidth-12),soft,700);
      if(m.note)text(m.note,x,y+43+size+3,18,cw,soft,500);
    }
  }
  // A single prominent official mark, without a competing web-address label.
  const logoWidth=232;
  let logoDrawn=false;
  try{
    const logo=await loadImage("/icons/trlg-logo.png");
    const lc=document.createElement("canvas");lc.width=logo.naturalWidth;lc.height=logo.naturalHeight;
    const lx=lc.getContext("2d");
    if(lx&&lc.width&&lc.height){
      lx.drawImage(logo,0,0);lx.globalCompositeOperation="source-in";lx.fillStyle=white;lx.fillRect(0,0,lc.width,lc.height);
      const lh=Math.min(94,logoWidth*lc.height/lc.width),lw=lh*lc.width/lc.height;
      ctx.drawImage(lc,(w-lw)/2,logoTop+(94-lh)/2,lw,lh);logoDrawn=true;
    }
  }catch{/* branded text fallback */}
  if(!logoDrawn){
    ctx.textAlign="center";text("TSURILOGUE",w/2,logoTop+24,40,inner,white,900);ctx.textAlign="left";
  }
  return new Promise((resolve,reject)=>c.toBlob(blob=>blob?resolve(blob):reject(new Error("PNGを作成できません。")),"image/png"));
}

