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
  tackle: {},
  weather: {},
  seaTemperature: {},
  lunar: {}
});
for (const forbidden of ["latitude", "longitude", "publicLatitude", "publicLongitude", "pointName", "groupIds", "catchProof", "verificationScore", "anomalyFindings"]) {
  assert.equal(Object.hasOwn(publicDocument, forbidden), false, `${forbidden} must not be copied`);
}
assert.equal(publicDocument.isPublic, true);

const routeSource = fs.readFileSync("src/app/api/media/live-data/route.ts", "utf8");
assert.match(routeSource, /fieldPath: "isPublic"/);
assert.match(routeSource, /booleanValue: true/);
assert.match(routeSource, /filter\(isExplicitlyPublic\)/);
assert.doesNotMatch(routeSource, /stale-while-revalidate/);

const catchesSource = fs.readFileSync("src/lib/catches.ts", "utf8");
assert.match(catchesSource, /writeBatch/);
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
