import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, runTransaction, setDoc, updateDoc, writeBatch } from "firebase/firestore";

const projectId = process.env.GCLOUD_PROJECT;
if (!projectId?.startsWith("demo-")) throw new Error("Refusing to test a non-demo Firebase project.");
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Firestore Emulator is required.");

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync(process.env.FIRESTORE_RULES_PATH || "firestore.rules", "utf8") }
  });
});
beforeEach(async () => env.clearFirestore());
after(async () => env.cleanup());

const owner = "owner";
const other = "other";
const groupAdmin = "group-admin";
const groupMember = "group-member";
const tournamentAdmin = "tournament-admin";
const appAdmin = "app-admin";

function authed(uid, token = {}) {
  return env.authenticatedContext(uid, token).firestore();
}
function unauthenticated() {
  return env.unauthenticatedContext().firestore();
}

function catchData(overrides = {}) {
  return {
    userId: owner,
    postedByUserId: owner,
    actualAnglerUserId: owner,
    imageUrl: null,
    fishType: "test fish",
    sizeCm: 10,
    caughtAt: "2026-12-08T00:00:00.000Z",
    createdAt: "2026-12-08T00:00:00.000Z",
    comment: "public comment",
    areaName: "test area",
    areaCode: "area-1",
    isPublic: false,
    publicShareEnabledAt: null,
    tackle: { lureName: "lure", lureColor: "blue", rodName: "rod", reelName: "reel", lineName: "line", leaderName: "leader" },
    tackleName: "setup",
    rod: "rod",
    reel: "reel",
    line: "line",
    leader: "leader",
    lure: "lure",
    weather: { weatherLabel: "sunny", weatherCode: 1, temperatureC: 20, windSpeedMs: 2, windDirectionDeg: 90, windDirectionLabel: "east", weatherSourceUrl: "internal" },
    seaTemperature: { seaTemperatureC: 18, seaTemperatureSourceUrl: "internal" },
    lunar: { lunarDay: 3, moonAge: 2.5, moonPhaseLabel: "internal" },
    tideDirection: "rising",
    tidePhase: 3,
    tidePhaseLabel: "上げ3分",
    primaryGroupId: null,
    groupIds: [],
    tournamentId: null,
    tournamentEntryStatus: "none",
    ...overrides
  };
}

function publicData(source, overrides = {}) {
  return {
    userId: source.userId,
    imageUrl: source.imageUrl,
    fishType: source.fishType,
    sizeCm: source.sizeCm,
    caughtAt: source.caughtAt,
    createdAt: source.createdAt,
    comment: source.comment,
    areaName: source.areaName,
    areaCode: source.areaCode,
    isPublic: true,
    publicShareEnabledAt: source.publicShareEnabledAt,
    publicAnglerName: "Test Angler",
    publicAnglerAvatarUrl: null,
    tackle: { lureName: source.tackle.lureName, lureColor: source.tackle.lureColor, rodName: source.tackle.rodName, reelName: source.tackle.reelName, lineName: source.tackle.lineName, leaderName: source.tackle.leaderName },
    tackleName: source.tackleName,
    rod: source.rod,
    reel: source.reel,
    line: source.line,
    leader: source.leader,
    lure: source.lure,
    weather: { weatherLabel: source.weather.weatherLabel, weatherCode: source.weather.weatherCode, temperatureC: source.weather.temperatureC, windSpeedMs: source.weather.windSpeedMs, windDirectionDeg: source.weather.windDirectionDeg, windDirectionLabel: source.weather.windDirectionLabel },
    seaTemperature: { seaTemperatureC: source.seaTemperature.seaTemperatureC },
    lunar: { lunarDay: source.lunar.lunarDay, moonAge: source.lunar.moonAge },
    tideDirection: source.tideDirection,
    tidePhase: source.tidePhase,
    tidePhaseLabel: source.tidePhaseLabel,
    ...overrides
  };
}

async function seed(entries) {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const [path, value] of Object.entries(entries)) await setDoc(doc(db, path), value);
  });
}

async function readRaw(path) {
  let result;
  await env.withSecurityRulesDisabled(async (context) => {
    const snapshot = await getDoc(doc(context.firestore(), path));
    result = { exists: snapshot.exists(), data: snapshot.exists() ? snapshot.data() : null };
  });
  return result;
}

async function atomicPublish(db, id, overrides = {}) {
  const catchRef = doc(db, "catches", id);
  const publicRef = doc(db, "publicCatches", id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(catchRef);
    const next = { ...snap.data(), ...overrides, isPublic: true, publicShareEnabledAt: "2026-12-08T01:00:00.000Z" };
    tx.update(catchRef, { ...overrides, isPublic: true, publicShareEnabledAt: next.publicShareEnabledAt });
    tx.set(publicRef, publicData(next));
  });
}

async function atomicEdit(db, id, changes) {
  const catchRef = doc(db, "catches", id);
  const publicRef = doc(db, "publicCatches", id);
  await runTransaction(db, async (tx) => {
    const [catchSnap, publicSnap] = await Promise.all([tx.get(catchRef), tx.get(publicRef)]);
    if (!catchSnap.exists()) throw new Error("missing catch");
    const next = { ...catchSnap.data(), ...changes };
    tx.update(catchRef, changes);
    if (next.isPublic === true) tx.set(publicRef, publicData(next, publicSnap.exists() ? { publicAnglerName: publicSnap.data().publicAnglerName } : {}));
    else if (publicSnap.exists()) tx.delete(publicRef);
  });
}

async function atomicUnpublish(db, id) {
  const batch = writeBatch(db);
  batch.update(doc(db, "catches", id), { isPublic: false, publicShareEnabledAt: null });
  batch.delete(doc(db, "publicCatches", id));
  await batch.commit();
}

async function atomicDelete(db, id) {
  await runTransaction(db, async (tx) => {
    const catchRef = doc(db, "catches", id);
    const publicRef = doc(db, "publicCatches", id);
    const catchSnapshot = await tx.get(catchRef);
    if (!catchSnapshot.exists()) throw new Error("missing catch");
    const publicSnapshot = catchSnapshot.data().isPublic === true ? await tx.get(publicRef) : null;
    tx.delete(catchRef);
    if (publicSnapshot?.exists()) tx.delete(publicRef);
  });
}

test("rejects public copy without source", async () => {
  const source = catchData({ isPublic: true, publicShareEnabledAt: "x" });
  await assertFails(setDoc(doc(authed(owner), "publicCatches", "c1"), publicData(source)));
});

test("rejects public copy for private source", async () => {
  const source = catchData();
  await seed({ "catches/c1": source });
  await assertFails(setDoc(doc(authed(owner), "publicCatches", "c1"), publicData({ ...source, isPublic: true })));
});

test("rejects public copy by another owner", async () => {
  const source = catchData({ isPublic: true, publicShareEnabledAt: "x" });
  await seed({ "catches/c1": source });
  await assertFails(setDoc(doc(authed(other), "publicCatches", "c1"), publicData(source)));
});

test("rejects forbidden top-level and nested fields", async () => {
  const source = catchData({ isPublic: true, publicShareEnabledAt: "x" });
  await seed({ "catches/c1": source });
  await assertFails(setDoc(doc(authed(owner), "publicCatches", "c1"), publicData(source, { latitude: 35 })));
  await assertFails(setDoc(doc(authed(owner), "publicCatches", "c1"), publicData(source, { weather: { ...publicData(source).weather, weatherSourceUrl: "secret" } })));
});

test("rejects important field mismatch", async () => {
  const source = catchData({ isPublic: true, publicShareEnabledAt: "x" });
  await seed({ "catches/c1": source });
  await assertFails(setDoc(doc(authed(owner), "publicCatches", "c1"), publicData(source, { sizeCm: 999 })));
});

test("rejects source-only unpublish and delete", async () => {
  const source = catchData({ isPublic: true, publicShareEnabledAt: "x" });
  await seed({ "catches/c1": source, "publicCatches/c1": publicData(source) });
  const db = authed(owner);
  await assertFails(updateDoc(doc(db, "catches", "c1"), { isPublic: false, publicShareEnabledAt: null }));
  await assertFails(deleteDoc(doc(db, "catches", "c1")));
});

test("allows atomic publish, edit, unpublish, and delete", async () => {
  await seed({ "catches/c1": catchData() });
  const db = authed(owner);
  await assertSucceeds(atomicPublish(db, "c1"));
  await assertSucceeds(atomicEdit(db, "c1", { sizeCm: 20, comment: "edited" }));
  await assertSucceeds(atomicUnpublish(db, "c1"));
  await assertSucceeds(atomicDelete(db, "c1"));
});

test("allows consistent legacy documents with optional public fields omitted", async () => {
  const source = catchData({ isPublic: true, publicShareEnabledAt: "x" });
  const exposed = publicData(source);
  for (const key of ["imageUrl", "comment", "areaCode", "tackleName", "rod", "reel", "line", "leader", "lure", "tideDirection", "tidePhase", "tidePhaseLabel"]) {
    delete source[key];
    delete exposed[key];
  }
  delete source.tackle.leaderName;
  delete exposed.tackle.leaderName;
  delete source.weather.windDirectionLabel;
  delete exposed.weather.windDirectionLabel;
  await seed({ "catches/c1": source });
  await assertSucceeds(setDoc(doc(authed(owner), "publicCatches", "c1"), exposed));
});

test("allows private edit/delete with no public copy", async () => {
  await seed({ "catches/c1": catchData() });
  const db = authed(owner);
  await assertSucceeds(updateDoc(doc(db, "catches", "c1"), { comment: "private edit" }));
  await assertSucceeds(deleteDoc(doc(db, "catches", "c1")));
});

test("allows private transaction delete with no public copy", async () => {
  await seed({ "catches/c1": catchData() });
  await assertSucceeds(atomicDelete(authed(owner), "c1"));
  assert.equal((await readRaw("catches/c1")).exists, false);
  assert.equal((await readRaw("publicCatches/c1")).exists, false);
});

test("allows public transaction delete with its public copy", async () => {
  const source = catchData({ isPublic: true, publicShareEnabledAt: "x" });
  await seed({ "catches/c1": source, "publicCatches/c1": publicData(source) });
  await assertSucceeds(atomicDelete(authed(owner), "c1"));
  assert.equal((await readRaw("catches/c1")).exists, false);
  assert.equal((await readRaw("publicCatches/c1")).exists, false);
});

test("repairs missing public copy on public edit", async () => {
  await seed({ "catches/c1": catchData({ isPublic: true, publicShareEnabledAt: "x" }) });
  await assertSucceeds(atomicEdit(authed(owner), "c1", { sizeCm: 22 }));
  assert.equal((await getDoc(doc(authed(owner), "publicCatches", "c1"))).data().sizeCm, 22);
});

test("removes stale public copy while editing private catch", async () => {
  const source = catchData();
  await seed({ "catches/c1": source, "publicCatches/c1": publicData({ ...source, isPublic: true, publicShareEnabledAt: "old" }) });
  await assertSucceeds(atomicEdit(authed(owner), "c1", { comment: "still private" }));
  assert.equal((await readRaw("publicCatches/c1")).exists, false);
});

test("rejected half-write changes neither document", async () => {
  const source = catchData({ isPublic: true, publicShareEnabledAt: "x" });
  await seed({ "catches/c1": source, "publicCatches/c1": publicData(source) });
  const db = authed(owner);
  const batch = writeBatch(db);
  batch.update(doc(db, "catches", "c1"), { sizeCm: 30 });
  batch.set(doc(db, "publicCatches", "c1"), publicData({ ...source, sizeCm: 999 }));
  await assertFails(batch.commit());
  assert.equal((await readRaw("catches/c1")).data.sizeCm, 10);
});

test("owner permissions and third-party/anonymous denial", async () => {
  await seed({ "catches/c1": catchData() });
  await assertSucceeds(updateDoc(doc(authed(owner), "catches", "c1"), { comment: "owner" }));
  await assertFails(updateDoc(doc(authed(other), "catches", "c1"), { comment: "other" }));
  await assertFails(getDoc(doc(unauthenticated(), "catches", "c1")));
});

test("anonymous user reads only explicitly public copies", async () => {
  const source = catchData({ isPublic: true, publicShareEnabledAt: "x" });
  await seed({ "publicCatches/public": publicData(source), "publicCatches/private": { ...publicData(source), isPublic: false } });
  await assertSucceeds(getDoc(doc(unauthenticated(), "publicCatches", "public")));
  await assertFails(getDoc(doc(unauthenticated(), "publicCatches", "private")));
});

test("owner and app admin can inspect malformed own public copy but third party cannot", async () => {
  const source = catchData({ isPublic: true, publicShareEnabledAt: "x" });
  await seed({ "publicCatches/malformed": { ...publicData(source), isPublic: false } });
  await assertSucceeds(getDoc(doc(authed(owner), "publicCatches", "malformed")));
  await assertSucceeds(getDoc(doc(authed(appAdmin, { admin: true }), "publicCatches", "malformed")));
  await assertFails(getDoc(doc(authed(other), "publicCatches", "malformed")));
});

test("group admin can atomically edit while member cannot", async () => {
  const source = catchData({ primaryGroupId: "g1", groupIds: ["g1"], isPublic: true, publicShareEnabledAt: "x" });
  await seed({
    "catches/c1": source,
    "publicCatches/c1": publicData(source),
    [`groupMembers/g1_${groupAdmin}`]: { status: "active", role: "admin" },
    [`groupMembers/g1_${groupMember}`]: { status: "active", role: "member" }
  });
  await assertSucceeds(atomicEdit(authed(groupAdmin), "c1", { sizeCm: 21 }));
  await assertFails(atomicEdit(authed(groupMember), "c1", { sizeCm: 22 }));
});

test("tournament admin and app admin retain valid write access", async () => {
  const source = catchData({ tournamentId: "t1", tournamentEntryStatus: "approved", isPublic: true, publicShareEnabledAt: "x" });
  await seed({
    "catches/c1": source,
    "publicCatches/c1": publicData(source),
    "tournaments/t1": { ownerId: "organizer", visibility: "public" },
    [`tournamentParticipants/t1_${tournamentAdmin}`]: { status: "active", role: "admin" }
  });
  await assertSucceeds(atomicEdit(authed(tournamentAdmin), "c1", { sizeCm: 23 }));
  await assertSucceeds(atomicEdit(authed(appAdmin, { admin: true }), "c1", { sizeCm: 24 }));
});

test("old client sequential lifecycle writes fail closed", async () => {
  await seed({ "catches/c1": catchData() });
  const db = authed(owner);
  await assertFails(updateDoc(doc(db, "catches", "c1"), { isPublic: true, publicShareEnabledAt: "x" }));
  assert.equal((await getDoc(doc(db, "catches", "c1"))).data().isPublic, false);
});

test("concurrent edit and unpublish cannot resurrect public copy", async () => {
  const source = catchData({ isPublic: true, publicShareEnabledAt: "x" });
  await seed({ "catches/c1": source, "publicCatches/c1": publicData(source) });
  const db = authed(owner);
  await Promise.allSettled([atomicEdit(db, "c1", { sizeCm: 31 }), atomicUnpublish(db, "c1")]);
  const finalCatch = await readRaw("catches/c1");
  const finalPublic = await readRaw("publicCatches/c1");
  assert.equal(finalCatch.data.isPublic, finalPublic.exists);
});

test("concurrent edit and publish remain consistent", async () => {
  await seed({ "catches/c1": catchData() });
  const db = authed(owner);
  await Promise.allSettled([atomicEdit(db, "c1", { sizeCm: 32 }), atomicPublish(db, "c1")]);
  const finalCatch = await readRaw("catches/c1");
  const finalPublic = await readRaw("publicCatches/c1");
  assert.equal(finalCatch.data.isPublic, finalPublic.exists);
  if (finalPublic.exists) assert.equal(finalCatch.data.sizeCm, finalPublic.data.sizeCm);
});

test("concurrent edit and delete do not leave public copy", async () => {
  const source = catchData({ isPublic: true, publicShareEnabledAt: "x" });
  await seed({ "catches/c1": source, "publicCatches/c1": publicData(source) });
  const db = authed(owner);
  await Promise.allSettled([atomicEdit(db, "c1", { sizeCm: 33 }), atomicDelete(db, "c1")]);
  const finalCatch = await readRaw("catches/c1");
  const finalPublic = await readRaw("publicCatches/c1");
  assert.equal(finalCatch.exists, finalPublic.exists);
});

test("two-device state changes and retries are idempotent", async () => {
  await seed({ "catches/c1": catchData() });
  const db1 = authed(owner);
  const db2 = authed(owner);
  await Promise.allSettled([atomicPublish(db1, "c1"), atomicPublish(db2, "c1")]);
  await assertSucceeds(atomicPublish(db1, "c1"));
  await Promise.allSettled([atomicUnpublish(db1, "c1"), atomicPublish(db2, "c1")]);
  const finalCatch = await readRaw("catches/c1");
  const finalPublic = await readRaw("publicCatches/c1");
  assert.equal(finalCatch.data.isPublic, finalPublic.exists);
});
