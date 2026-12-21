import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const privacySource = fs.readFileSync("src/lib/publicCatchPrivacy.ts", "utf8");
const compiled = ts.transpileModule(privacySource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText;
const module = { exports: {} };
vm.runInNewContext(compiled, { module, exports: module.exports, Date, Object, Array, Number, Boolean });
const { normalizePublicCatchForLiveData, isExplicitlyPublic, buildPublicCatchDocument } = module.exports;

for (const value of [false, undefined, null, "true", 1, {}]) {
  const item = normalizePublicCatchForLiveData({ isPublic: value, fishType: "test" });
  assert.equal(isExplicitlyPublic(item), false, `isPublic=${String(value)} must be private`);
}
assert.equal(isExplicitlyPublic(normalizePublicCatchForLiveData({ isPublic: true })), true);

const publicDocument = buildPublicCatchDocument({
  userId: "owner",
  imageUrl: null,
  fishType: "test fish",
  sizeCm: 10,
  caughtAt: "2026-12-08T00:00:00.000Z",
  createdAt: "2026-12-08T00:00:00.000Z",
  comment: "public comment",
  latitude: 35,
  longitude: 139,
  publicLatitude: 34.9,
  publicLongitude: 138.9,
  pointName: "secret point",
  areaName: "area",
  areaCode: "area-code",
  isPublic: true,
  publicShareEnabledAt: "2026-12-08T00:00:00.000Z",
  publicAnglerName: "angler",
  publicAnglerAvatarUrl: null,
  tackle: { lureName: "lure", lureColor: "blue", rodName: "rod", reelName: "reel", lineName: "line", leaderName: "leader", internalMemo: "secret" },
  weather: { weatherLabel: "sunny", weatherCode: 1, temperatureC: 20, windSpeedMs: 2, windDirectionDeg: 90, windDirectionLabel: "east", weatherSourceUrl: "secret" },
  seaTemperature: { seaTemperatureC: 18, seaTemperatureSourceUrl: "secret" },
  lunar: { lunarDay: 3, moonAge: 2.5, moonPhaseLabel: "secret" },
  tideDirection: "rising",
  tidePhase: 3,
  tidePhaseLabel: "上げ3分"
});
for (const forbidden of ["latitude", "longitude", "publicLatitude", "publicLongitude", "pointName", "groupIds", "catchProof", "verificationScore", "anomalyFindings"]) {
  assert.equal(Object.hasOwn(publicDocument, forbidden), false, `${forbidden} must not be copied`);
}
assert.equal(publicDocument.isPublic, true);
assert.deepEqual(Object.keys(publicDocument.tackle).sort(), ["leaderName", "lineName", "lureColor", "lureName", "reelName", "rodName"]);
assert.deepEqual(Object.keys(publicDocument.weather).sort(), ["temperatureC", "weatherCode", "weatherLabel", "windDirectionDeg", "windDirectionLabel", "windSpeedMs"]);
assert.deepEqual(Object.keys(publicDocument.seaTemperature), ["seaTemperatureC"]);
assert.deepEqual(Object.keys(publicDocument.lunar).sort(), ["lunarDay", "moonAge"]);

const routeSource = fs.readFileSync("src/app/api/media/live-data/route.ts", "utf8");
assert.match(routeSource, /fieldPath: "isPublic"/);
assert.match(routeSource, /booleanValue: true/);
assert.match(routeSource, /filter\(isExplicitlyPublic\)/);
assert.doesNotMatch(routeSource, /stale-while-revalidate/);

const catchesSource = fs.readFileSync("src/lib/catches.ts", "utf8");
assert.match(catchesSource, /runTransaction/);
assert.match(catchesSource, /snapshot\.data\(\)\.isPublic === true \? await transaction\.get\(publicRef\) : null/);
assert.match(catchesSource, /if \(publicSnapshot\?\.exists\(\)\) transaction\.delete\(publicRef\)/);
assert.doesNotMatch(catchesSource, /public catch sync update failed/);
assert.doesNotMatch(catchesSource, /public catch cleanup failed/);

const rulesSource = fs.readFileSync("firestore.rules", "utf8");
assert.match(rulesSource, /publicCatchMatchesSource/);
assert.match(rulesSource, /getAfter\(/);

const rankingSource = fs.readFileSync("src/app/ranking/page.tsx", "utf8");
assert.match(rankingSource, /getUserCatches\(userId\)/);
assert.doesNotMatch(rankingSource, /filter\([^)]*isPublic/);
assert.match(rankingSource, /自分の釣果ランキング/);
assert.match(rankingSource, /My catch rankings/);

console.log("Public data privacy regression checks passed.");
