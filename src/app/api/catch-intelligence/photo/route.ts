import { NextResponse } from "next/server";
import { getBearerToken, verifyFirebaseIdToken, getServiceAccountAccessToken, getFirestoreDocument, getErrorStatus } from "@/lib/server/firebaseRest";
import { ownedResearchPhotoUrl, MAX_REPORT_PHOTO_BYTES, REPORT_IMAGE_TYPES } from "@/lib/catchResearchPhoto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {"Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff"};
function fail(status:number) { return NextResponse.json({error:"写真を取得できません。端末から写真を選択してください。"}, {status,headers}); }

export async function GET(request:Request) {
  try {
    const token = getBearerToken(request);
    const {uid} = await verifyFirebaseIdToken(token);
    const id = new URL(request.url).searchParams.get("catchId");
    if (!id || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return fail(400);
    const access = await getServiceAccountAccessToken();
    const [record,profile,grant] = await Promise.all([
      getFirestoreDocument("catches/"+id,access),
      getFirestoreDocument("users/"+encodeURIComponent(uid),access),
      getFirestoreDocument("catchResearchAccess/"+encodeURIComponent(uid),access)
    ]);
    const claims = JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8"));
    const admin = claims.sub === uid && claims.admin === true;
    if (profile?.subscriptionPlan !== "tester" && grant?.enabled !== true && !admin) return fail(403);
    if (!record || record.userId !== uid) return fail(404);
    const url = ownedResearchPhotoUrl(record.imageUrl,uid,process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET);
    if (!url) return fail(404);
    const res = await fetch(url,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
    const type = res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
    if (!res.ok || !res.body || !REPORT_IMAGE_TYPES.includes(type)) return fail(415);
    if (Number(res.headers.get("content-length")) > MAX_REPORT_PHOTO_BYTES) { await res.body.cancel(); return fail(413); }
    const reader = res.body.getReader();
    let size=0;
    const chunks:Uint8Array[]=[];
    try {
      while(true) {
        const {done,value}=await reader.read();
        if(done) break;
        size+=value.length;
        if(size>MAX_REPORT_PHOTO_BYTES){await reader.cancel();return fail(413);}
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size);
    let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    return new NextResponse(bytes,{headers:{...headers,"Content-Type":type}});
  }catch(error){return fail(getErrorStatus(error)===401?401:502);}
}
