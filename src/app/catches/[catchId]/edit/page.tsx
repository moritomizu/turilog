"use client";

import { Loader } from "@googlemaps/js-api-loader";
import { useCallback, useEffect, useRef, useState, type FormEvent, use } from "react";
import { AuthGate } from "@/components/AuthGate";
import { PageHeader } from "@/components/PageHeader";
import { buildCatchProofPackage, calculateVerificationScore, checkRankingEligibility } from "@/lib/catchVerification";
import { emptyTackleInfo, getCatchById, getUserCatches, updateCatch, uploadMeasurementPhoto } from "@/lib/catches";
import { getFishingAreaById, getNearestFishingArea, groupedFishingAreas } from "@/lib/fishingAreas";
import { formatCoordinate } from "@/lib/location";
import { generateBlurredLocation, getAreaFromLocation, getDefaultBlurRadius } from "@/lib/locationBlur";
import { getTournament } from "@/lib/tournaments";
import type { Catch, LocationPoint, TackleInfo } from "@/types";

export default function CatchEditPage(props: { params: Promise<{ catchId: string }> }) {
  const params = use(props.params);
  return <AuthGate>{(user) => <CatchEdit catchId={params.catchId} userId={user.uid} />}</AuthGate>;
}

function CatchEdit({ catchId, userId }: { catchId: string; userId: string }) {
  const [item, setItem] = useState<Catch | null>(null);
  const [fishType, setFishType] = useState("");
  const [sizeCm, setSizeCm] = useState("");
  const [caughtAt, setCaughtAt] = useState("");
  const [comment, setComment] = useState("");
  const [tackle, setTackle] = useState<TackleInfo>(emptyTackleInfo());
  const [location, setLocation] = useState<LocationPoint | null>(null);
  const [manualLatitude, setManualLatitude] = useState("");
  const [manualLongitude, setManualLongitude] = useState("");
  const [selectedAreaId, setSelectedAreaId] = useState("");
  const [areaName, setAreaName] = useState("");
  const [pointName, setPointName] = useState("");
  const [boatName, setBoatName] = useState("");
  const [measurementPhotoUrl, setMeasurementPhotoUrl] = useState<string | null>(null);
  const [measurementFile, setMeasurementFile] = useState<File | null>(null);
  const [removeMeasurementPhoto, setRemoveMeasurementPhoto] = useState(false);
  const [message, setMessage] = useState("読み込み中です。");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getCatchById(catchId)
      .then((result) => {
        if (!result) {
          setMessage("釣果が見つかりません。");
          return;
        }
        if (result.userId !== userId) {
          setMessage("この釣果を編集する権限がありません。");
          return;
        }
        setItem(result);
        setFishType(result.fishType);
        setSizeCm(String(result.sizeCm));
        setCaughtAt(toLocalInputValue(new Date(result.caughtAt)));
        setComment(result.comment);
        setTackle(result.tackle ?? emptyTackleInfo());
        setAreaName(result.areaName);
        setPointName(result.pointName);
        setBoatName(result.boatName ?? "");
        setMeasurementPhotoUrl(result.measurementPhotoUrl ?? null);
        if (result.latitude != null && result.longitude != null) {
          const point = { latitude: result.latitude, longitude: result.longitude };
          setLocation(point);
          setManualLatitude(String(point.latitude));
          setManualLongitude(String(point.longitude));
          const nearest = getNearestFishingArea(point);
          if (nearest) setSelectedAreaId(nearest.area.id);
        }
        setMessage("");
      })
      .catch((error) => setMessage(error instanceof Error ? error.message : "釣果を読み込めませんでした。"));
  }, [catchId, userId]);

  const applyLocation = useCallback((point: LocationPoint, nextAreaName = "", nextPointName = "", options: { inferArea?: boolean; message?: string } = {}) => {
    setLocation(point);
    setManualLatitude(String(point.latitude));
    setManualLongitude(String(point.longitude));
    if (nextPointName) setPointName(nextPointName);
    if (nextAreaName) {
      setAreaName(nextAreaName);
    } else if (options.inferArea) {
      const nearest = getNearestFishingArea(point);
      if (nearest) {
        setSelectedAreaId(nearest.area.id);
        setAreaName(`${nearest.area.prefecture}・${nearest.area.name}`);
      }
    }
    setMessage(options.message ?? "位置を設定しました。");
  }, []);

  function handleAreaChange(areaId: string) {
    setSelectedAreaId(areaId);
    const area = getFishingAreaById(areaId);
    if (!area) return;
    applyLocation(area, `${area.prefecture}・${area.name}`, "", { message: `${area.prefecture}・${area.name} の代表地点を設定しました。地図でピンを微調整できます。` });
  }

  function applyManualLocation() {
    const latitude = Number(manualLatitude);
    const longitude = Number(manualLongitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      setMessage("緯度と経度を数字で入力してください。");
      return;
    }
    applyLocation({ latitude, longitude }, "", "", { inferArea: true, message: "入力した位置を設定しました。" });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!item) return;
    const nextSize = Number(sizeCm);
    const nextCaughtAt = new Date(caughtAt);
    if (!fishType.trim() || !Number.isFinite(nextSize) || nextSize <= 0 || !Number.isFinite(nextCaughtAt.getTime())) {
      setMessage("魚種・サイズ・日時を正しく入力してください。");
      return;
    }
    setBusy(true);
    setMessage("保存しています。");
    try {
      const blurRadiusMeters = location ? item.blurRadiusMeters ?? getDefaultBlurRadius() : null;
      const blurredLocation = location && blurRadiusMeters ? generateBlurredLocation(location.latitude, location.longitude, blurRadiusMeters) : null;
      const inferredArea = location ? getAreaFromLocation(location.latitude, location.longitude) : { areaName: "", areaCode: "" };
      const savedAreaName = areaName || inferredArea.areaName;
      let nextMeasurementPhotoUrl = removeMeasurementPhoto ? null : measurementPhotoUrl;
      if (measurementFile) nextMeasurementPhotoUrl = await uploadMeasurementPhoto(userId, measurementFile);
      const nextMeasurementMethod = nextMeasurementPhotoUrl ? "measurePhoto" : "manual";
      const basePatch = {
        fishType: fishType.trim(),
        sizeCm: nextSize,
        caughtAt: nextCaughtAt.toISOString(),
        comment,
        tackle,
        tackleId: item.tackleId ?? null,
        tackleName: item.tackleName ?? "",
        rod: tackle.rodName,
        reel: tackle.reelName,
        line: tackle.lineName,
        leader: tackle.leaderName,
        lure: [tackle.lureName, tackle.lureColor].filter(Boolean).join(" / "),
        latitude: location?.latitude ?? null,
        longitude: location?.longitude ?? null,
        publicLatitude: blurredLocation?.latitude ?? null,
        publicLongitude: blurredLocation?.longitude ?? null,
        locationVisibility: location ? "exact" : "hidden",
        areaName: savedAreaName,
        areaCode: inferredArea.areaCode,
        pointName: pointName.trim(),
        boatName: boatName.trim(),
        blurRadiusMeters,
        locationUpdatedAt: location ? new Date().toISOString() : null,
        measurementPhotoUrl: nextMeasurementPhotoUrl,
        measurementMethod: nextMeasurementMethod
      } as const;
      const updatedForProof = { ...item, ...basePatch };
      const tournament = updatedForProof.tournamentId ? await getTournament(updatedForProof.tournamentId).catch(() => null) : null;
      const generatedAt = new Date().toISOString();
      const previousCatches = await getUserCatches(updatedForProof.userId).catch(() => []);
      const catchProof = buildCatchProofPackage(updatedForProof, {
        generatedAt,
        tournamentStartAt: tournament?.startAt ?? null,
        tournamentEndAt: tournament?.endAt ?? null,
        tournamentTargetFishTypes: tournament?.targetFishTypes ?? [],
        tournamentAllowedAreaCodes: tournament?.allowedAreaCodes ?? [],
        tournamentAllowedAreas: tournament?.allowedAreas ?? [],
        previousCatches
      });
      const verificationScore = calculateVerificationScore(catchProof);
      const rankingEligibility = checkRankingEligibility(updatedForProof, verificationScore);
      await updateCatch(item.id, {
        ...basePatch,
        catchProof,
        verificationScore,
        anomalyFindings: catchProof.anomalyFindings,
        rankingEligibility
      });
      window.location.href = "/catches";
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存できませんでした。");
      setBusy(false);
    }
  }

  const canEdit = Boolean(item && item.userId === userId);

  return (
    <>
      <PageHeader title="釣果編集" actionHref="/catches" actionLabel="一覧" />
      <main className="mx-auto max-w-xl px-4 pb-10 pt-5">
        {message ? <p className="mb-4 rounded bg-white p-4 text-sm font-bold text-slate-700 shadow-soft">{message}</p> : null}
        {canEdit ? (
          <form onSubmit={handleSubmit} className="space-y-5">
            <section className="rounded border border-teal-100 bg-white p-4 shadow-soft">
              <Field label="魚種" value={fishType} onChange={setFishType} required />
              <div className="mt-4">
                <Field label="サイズ cm" type="number" value={sizeCm} onChange={setSizeCm} required />
              </div>
              <div className="mt-4">
                <Field label="釣った日時" type="datetime-local" value={caughtAt} onChange={setCaughtAt} required />
              </div>
              <label className="mt-4 block">
                <span className="text-sm font-bold">コメント</span>
                <textarea value={comment} onChange={(event) => setComment(event.target.value)} className="mt-2 min-h-24 w-full rounded border border-slate-300 bg-white p-3 text-base" />
              </label>
            </section>

            <section className="rounded border border-teal-100 bg-white p-4 shadow-soft">
              <h2 className="text-sm font-black">タックル</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">釣果投稿時と同じように、ルアー・ロッド・リールなどを後から調整できます。</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <TackleField label="ルアー" field="lureName" tackle={tackle} setTackle={setTackle} placeholder="例: カゲロウ100F" />
                <TackleField label="カラー" field="lureColor" tackle={tackle} setTackle={setTackle} placeholder="例: チャートバック" />
                <TackleField label="ロッド" field="rodName" tackle={tackle} setTackle={setTackle} placeholder="例: 9.6ft ML" />
                <TackleField label="リール" field="reelName" tackle={tackle} setTackle={setTackle} placeholder="例: 4000XG" />
                <TackleField label="ライン" field="lineName" tackle={tackle} setTackle={setTackle} placeholder="例: PE1.0号" />
                <TackleField label="リーダー" field="leaderName" tackle={tackle} setTackle={setTackle} placeholder="例: フロロ20lb" />
              </div>
            </section>

            <section className="rounded border border-teal-100 bg-white p-4 shadow-soft">
              <h2 className="text-sm font-black">サイズ確認用写真（任意）</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">大会やランキングでサイズ確認が必要な場合に使用します。メジャーと魚が一緒に写った写真を推奨します。</p>
              {measurementPhotoUrl && !removeMeasurementPhoto ? (
                <div className="mt-3 rounded bg-foam p-3 text-sm font-bold">
                  <a href={measurementPhotoUrl} target="_blank" rel="noreferrer" className="text-water underline">現在のサイズ確認用写真を見る</a>
                  <button type="button" onClick={() => setRemoveMeasurementPhoto(true)} className="mt-3 block rounded border border-coral px-3 py-2 text-xs font-black text-coral">サイズ確認用写真を削除</button>
                </div>
              ) : null}
              {removeMeasurementPhoto ? <p className="mt-2 rounded bg-orange-50 p-2 text-xs font-bold text-coral">保存時にサイズ確認用写真を削除します。</p> : null}
              <input type="file" accept="image/*" onChange={(event) => {
                setMeasurementFile(event.target.files?.[0] ?? null);
                if (event.target.files?.[0]) setRemoveMeasurementPhoto(false);
              }} className="mt-3 w-full rounded border border-slate-300 bg-white p-3 text-base" />
              <p className="mt-2 text-xs font-bold leading-5 text-slate-500">メジャーと魚体全体が写る写真を登録すると、今後のサイズ確認や大会承認で役立ちます。</p>
            </section>

            <section className="rounded border border-teal-100 bg-white p-4 shadow-soft">
              <h2 className="text-sm font-black">釣果ポイント</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">エリアを選んでから、地図のピンで細かい位置を調整できます。</p>
              <label className="mt-3 block">
                <span className="text-sm font-bold">エリア</span>
                <select value={selectedAreaId} onChange={(event) => handleAreaChange(event.target.value)} className="mt-2 w-full rounded border border-slate-300 bg-white p-4 text-base font-bold">
                  <option value="">選択してください</option>
                  {Object.entries(groupedFishingAreas()).map(([prefecture, areas]) => (
                    <optgroup key={prefecture} label={prefecture}>
                      {areas.map((area) => (
                        <option key={area.id} value={area.id}>{area.name}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <MapPicker location={location} onPick={(point) => applyLocation(point, "", "", { inferArea: true, message: "ピンの場所を釣果ポイントに設定しました。" })} />
              <p className="mt-3 text-sm text-slate-600">現在位置: 緯度 {formatCoordinate(location?.latitude)} / 経度 {formatCoordinate(location?.longitude)}</p>
              <label className="mt-3 block">
                <span className="text-sm font-bold">船名（任意）</span>
                <input value={boatName} onChange={(event) => setBoatName(event.target.value)} className="mt-2 w-full rounded border border-slate-300 bg-white p-3 text-base font-bold" placeholder="例: 〇〇丸 / 〇〇艇" />
              </label>
              <label className="mt-3 block">
                <span className="text-sm font-bold">ポイント名（任意）</span>
                <input value={pointName} onChange={(event) => setPointName(event.target.value)} className="mt-2 w-full rounded border border-slate-300 bg-white p-3 text-base font-bold" placeholder="例: いつもの堤防先端" />
              </label>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Field label="緯度" type="number" value={manualLatitude} onChange={setManualLatitude} />
                <Field label="経度" type="number" value={manualLongitude} onChange={setManualLongitude} />
              </div>
              <button type="button" onClick={applyManualLocation} className="tap-target mt-3 w-full rounded border border-water bg-white px-4 py-3 text-sm font-black text-water">入力した場所を使う</button>
            </section>

            <button disabled={busy} className="tap-target w-full rounded bg-water px-5 py-4 text-lg font-black text-white shadow-soft disabled:opacity-60">
              {busy ? "保存中..." : "編集内容を保存"}
            </button>
          </form>
        ) : null}
      </main>
    </>
  );
}

function MapPicker({ location, onPick }: { location: LocationPoint | null; onPick: (point: LocationPoint) => void }) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.Marker | null>(null);
  const onPickRef = useRef(onPick);
  const initialLocationRef = useRef(location);
  const [message, setMessage] = useState("地図を読み込んでいます。");

  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    let mounted = true;
    const timeoutId = window.setTimeout(() => {
      if (mounted && !mapInstanceRef.current) {
        setMessage("地図の読み込みに時間がかかっています。表示されない場合は、Google Maps APIキーのドメイン制限を確認してください。");
      }
    }, 8000);
    async function load() {
      const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
      if (!apiKey) {
        setMessage("Google Maps APIキーが未設定です。NEXT_PUBLIC_GOOGLE_MAPS_API_KEYを確認してください。");
        return;
      }
      const google = await new Loader({ apiKey, version: "weekly" }).load();
      if (!mounted || !mapRef.current) return;
      const initialLocation = initialLocationRef.current;
      const center = initialLocation ? { lat: initialLocation.latitude, lng: initialLocation.longitude } : { lat: 34.617, lng: 135.015 };
      const map = new google.maps.Map(mapRef.current, {
        center,
        zoom: initialLocation ? 14 : 9,
        streetViewControl: false,
        mapTypeControl: false,
        fullscreenControl: false,
        clickableIcons: false,
        gestureHandling: "greedy"
      });
      mapInstanceRef.current = map;
      markerRef.current = new google.maps.Marker({ position: center, map, draggable: true });
      function setPoint(latLng: google.maps.LatLng) {
        const point = { latitude: latLng.lat(), longitude: latLng.lng() };
        markerRef.current?.setPosition(latLng);
        onPickRef.current(point);
        setMessage("ピンの場所を釣果ポイントに設定しました。");
      }
      map.addListener("click", (event: google.maps.MapMouseEvent) => {
        if (event.latLng) setPoint(event.latLng);
      });
      markerRef.current.addListener("dragend", () => {
        const position = markerRef.current?.getPosition();
        if (position) setPoint(position);
      });
      setMessage("地図をタップ、ピンを動かす、または地図中心を指定して場所を決められます。");
    }
    load().catch((error) => {
      const detail = error instanceof Error ? error.message : "地図を表示できませんでした。";
      setMessage(`${detail} Google Maps APIキー、Maps JavaScript APIの有効化、HTTPリファラー制限を確認してください。`);
    });
    return () => {
      mounted = false;
      window.clearTimeout(timeoutId);
    };
  }, []);

  useEffect(() => {
    if (!location || !mapInstanceRef.current || !markerRef.current) return;
    const nextPosition = { lat: location.latitude, lng: location.longitude };
    markerRef.current.setPosition(nextPosition);
    mapInstanceRef.current.panTo(nextPosition);
  }, [location]);

  function pickMapCenter() {
    const center = mapInstanceRef.current?.getCenter();
    if (!center) return;
    const point = { latitude: center.lat(), longitude: center.lng() };
    markerRef.current?.setPosition(center);
    onPickRef.current(point);
    setMessage("地図中心の場所を釣果ポイントに設定しました。");
  }

  return (
    <div className="mt-3">
      <div ref={mapRef} className="h-80 w-full rounded border border-teal-100 bg-white" />
      <button type="button" onClick={pickMapCenter} className="tap-target mt-2 w-full rounded border border-water bg-white px-4 py-3 text-sm font-black text-water">
        地図中心をピン位置にする
      </button>
      <p className="mt-2 text-xs font-bold leading-5 text-slate-600">{message}</p>
    </div>
  );
}

function TackleField({
  label,
  field,
  tackle,
  setTackle,
  placeholder
}: {
  label: string;
  field: keyof TackleInfo;
  tackle: TackleInfo;
  setTackle: (value: TackleInfo) => void;
  placeholder?: string;
}) {
  return (
    <div>
      <Field label={label} value={tackle[field]} onChange={(value) => setTackle({ ...tackle, [field]: value })} placeholder={placeholder} />
    </div>
  );
}

function Field({ label, value, onChange, type = "text", required, placeholder }: { label: string; value: string; onChange: (value: string) => void; type?: string; required?: boolean; placeholder?: string }) {
  const inputClass = type === "datetime-local"
    ? "mt-2 block w-full min-w-0 max-w-full appearance-none rounded border border-slate-300 bg-white p-3 text-left text-[16px] font-bold leading-tight"
    : "mt-2 block w-full rounded border border-slate-300 bg-white p-3 text-base font-bold";

  return (
    <label className="block">
      <span className="text-sm font-bold">{label}</span>
      <input required={required} type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className={inputClass} />
    </label>
  );
}

function toLocalInputValue(date: Date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 16);
}
