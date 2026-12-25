import type { Catch } from "@/types";

export type PublicCatchForLiveData = {
  isPublic: boolean;
  fishType: string;
  sizeCm: number;
  caughtAt: string;
  createdAt: string;
  areaName: string;
  areaCode: string;
  tackleName: string;
  lure: string;
  rod: string;
  reel: string;
  fishingGenre: string;
  method: string;
  tackle: {
    lureName: string;
    lureColor: string;
  };
};

export function normalizePublicCatchForLiveData(data: Record<string, unknown>): PublicCatchForLiveData {
  const tackle = isRecord(data.tackle) ? data.tackle : {};
  return {
    isPublic: data.isPublic === true,
    fishType: getString(data.fishType),
    sizeCm: getNumber(data.sizeCm),
    caughtAt: getString(data.caughtAt),
    createdAt: getString(data.createdAt),
    areaName: getString(data.areaName),
    areaCode: getString(data.areaCode),
    tackleName: getString(data.tackleName),
    lure: getString(data.lure),
    rod: getString(data.rod),
    reel: getString(data.reel),
    fishingGenre: getString(data.fishingGenre),
    method: getString(data.method),
    tackle: {
      lureName: getString(tackle.lureName),
      lureColor: getString(tackle.lureColor)
    }
  };
}

export function isExplicitlyPublic(item: { isPublic: boolean }) {
  return item.isPublic === true;
}

export function buildPublicCatchDocument(
  item: Catch,
  publicAngler?: { name: string; avatarUrl: string | null }
): Record<string, unknown> {
  return removeUndefinedDeep({
    userId: item.userId,
    imageUrl: item.imageUrl,
    fishType: item.fishType,
    sizeCm: item.sizeCm,
    caughtAt: item.caughtAt,
    createdAt: item.createdAt,
    comment: item.comment,
    areaName: item.areaName,
    areaCode: item.areaCode,
    isPublic: true,
    publicShareEnabledAt: item.publicShareEnabledAt || new Date().toISOString(),
    publicAnglerName: publicAngler?.name || item.publicAnglerName || "",
    publicAnglerAvatarUrl: publicAngler?.avatarUrl ?? item.publicAnglerAvatarUrl ?? null,
    tackle: {
      lureName: item.tackle.lureName,
      lureColor: item.tackle.lureColor,
      rodName: item.tackle.rodName,
      reelName: item.tackle.reelName,
      lineName: item.tackle.lineName,
      leaderName: item.tackle.leaderName
    },
    tackleName: item.tackleName,
    rod: item.rod,
    reel: item.reel,
    line: item.line,
    leader: item.leader,
    lure: item.lure,
    weather: {
      weatherLabel: item.weather.weatherLabel,
      weatherCode: item.weather.weatherCode,
      temperatureC: item.weather.temperatureC,
      windSpeedMs: item.weather.windSpeedMs,
      windDirectionDeg: item.weather.windDirectionDeg,
      windDirectionLabel: item.weather.windDirectionLabel
    },
    seaTemperature: {
      seaTemperatureC: item.seaTemperature.seaTemperatureC
    },
    lunar: {
      lunarDay: item.lunar.lunarDay,
      moonAge: item.lunar.moonAge
    },
    tideDirection: item.tideDirection,
    tidePhase: item.tidePhase,
    tidePhaseLabel: item.tidePhaseLabel
  });
}

function removeUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => removeUndefinedDeep(item)).filter((item) => item !== undefined) as T;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .map(([key, item]) => [key, removeUndefinedDeep(item)]);
    return Object.fromEntries(entries) as T;
  }
  return value;
}

function getString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function getNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
