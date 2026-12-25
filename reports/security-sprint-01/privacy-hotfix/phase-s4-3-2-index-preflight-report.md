# Phase S4.3.2 — Firestore Composite Index Preflight Report

Date: 2026-12-08 JST  
Scope: READ ONLY  
Firebase project: `funelog-4b3dc`  
Database: `(default)`  
PR: #7 / `577e14710468d411375228c572ed9f864104b715`

## 1. Git and Production alignment

| Target | Observed SHA / state |
|---|---|
| `origin/main` | `e34b71bab7f08196d586a712b4598c118dfe326a` |
| Remote `main` | `e34b71bab7f08196d586a712b4598c118dfe326a` |
| Production base supplied and previously verified | `e34b71bab7f08196d586a712b4598c118dfe326a` |
| PR #7 remote head | `577e14710468d411375228c572ed9f864104b715` |
| PR #7 | Open, Draft, mergeable |

The existing PR #5, PR #6, PR #7, G3-A, main, and Production branches/worktrees were not changed.

## 2. Firebase connection, authentication, and permissions

- Local Firebase CLI version: `15.38.1` from the PR worktree development dependency.
- The CLI has no authenticated session. `firebase projects:list --json` returned an authentication error. No login, token creation, or local project alias was added.
- The repository has no `.firebaserc`; therefore a future CLI command must always specify `--project funelog-4b3dc` explicitly.
- Firebase Console is authenticated to the intended project and can read `(default)` database indexes.
- The Console exposed the enabled **Add index** flow and allowed entry into the structured-index form. This is strong UI evidence of index-management access, but the final create permission was not exercised because this phase is READ ONLY.
- No Service Account, Production credential, Firebase setting, or data was read or modified by the local CLI.

## 3. Existing Production composite indexes

The Firebase Console **Manual** index list contained exactly one entry:

| Collection | Query scope | Fields | Index ID | Status |
|---|---|---|---|---|
| `catches` | COLLECTION | `userId ASCENDING`, `caughtAt DESCENDING`, implicit `__name__ DESCENDING` | `CICAgOjXh4EK` | Enabled |

Observed pagination: `1–1 / 1`. There was no existing, building, failed, or duplicate `publicCatches` composite index.

## 4. Repository-to-Production diff

`origin/main:firestore.indexes.json` matches the one enabled Production composite index. PR #7 preserves that entry and adds only:

```json
{
  "collectionGroup": "publicCatches",
  "queryScope": "COLLECTION",
  "fields": [
    { "fieldPath": "isPublic", "order": "ASCENDING" },
    { "fieldPath": "caughtAt", "order": "DESCENDING" }
  ]
}
```

The definition exactly matches the Living API query: equality on `isPublic`, descending order on `caughtAt`, limit 500. `fieldOverrides` remains empty.

## 5. Console versus CLI

### Firebase Console individual addition — recommended

- Adds exactly one reviewed index.
- Does not reconcile or propose deletion of unrelated remote indexes.
- Current authenticated Console session already targets `funelog-4b3dc/(default)`.
- The result and build status are visible immediately.

### Firebase CLI index deployment — not recommended for this one-index change

- The local CLI is currently unauthenticated.
- `firebase deploy --only firestore:indexes --project funelog-4b3dc` deploys the complete JSON definition, not one selected entry.
- A future remote-only index absent from the local file could produce a reconciliation/deletion prompt; this is avoidable for the present task.
- The CLI remains suitable later for reproducible full configuration deployment after authentication, a fresh remote inventory, and explicit review of every proposed change.

## 6. Exact approved execution procedure (not executed)

1. Open Firebase Console → project `funelog-4b3dc` → Firestore Database → `(default)` → Indexes → Manual.
2. Reconfirm the existing `catches` index remains Enabled and the target index is still absent.
3. Select **Add index** → **Create structured index**.
4. Collection ID: `publicCatches`.
5. Query scope: **Collection**.
6. Add field `isPublic` with **Ascending** order.
7. Add field `caughtAt` with **Descending** order.
8. Review that no additional field, collection-group scope, vector option, or deletion is selected.
9. Only after separate owner approval, select **Create** once.
10. Record the new index ID and status; wait until **Enabled**. Do not deploy the app or Rules while it is Building or Failed.

## 7. Cost Impact Review

- New fixed service: none; expected fixed cost is 0 JPY.
- The index adds one composite-index entry for each qualifying `publicCatches` document containing the indexed fields. Exact bytes cannot be determined without Production document cardinality and value lengths; no data scan was performed.
- Firestore bills stored index data as database storage, measured daily. Each entry contains collection/document naming data and the indexed field values.
- Existing and future writes to qualifying `publicCatches` also maintain this index. The application document-write count is unchanged; index storage/write amplification increases by one composite entry per qualifying document.
- Initial creation performs a managed backfill. Build time depends on matching existing data volume and is at least several minutes even for small/empty datasets. No application document reads, writes, or deletes are added by this preflight.
- Query cost remains bounded by the existing API limit of 500 and cache policy. The index enables the query; it does not remove the previously reported possible read increase from the 60-second Living API cache.
- No Storage bucket, Cloud Function, listener, network service, plan, or fixed infrastructure is added.

References: [Firestore index management](https://firebase.google.com/docs/firestore/query-data/indexing), [Firestore billing and index storage](https://firebase.google.com/docs/firestore/pricing), [index entry size calculation](https://firebase.google.com/docs/firestore/storage-size).

## 8. Preview Living API verification after index creation

Preconditions: index status is **Enabled**, PR #7 Preview status is green, and the deployment commit is exactly `577e14710468d411375228c572ed9f864104b715`.

1. From the PR #7 Vercel check, open the deployment associated with the exact head SHA.
2. Request `/api/media/live-data` and a bounded filter example such as `/api/media/live-data?days=30`.
3. Expect HTTP 200 and the existing response keys: `totalCatches`, `averageSize`, `maxSize`, `popularFish`, `popularArea`, `popularTimeRange`, `latestUpdatedAt`.
4. Confirm `Cache-Control: public, s-maxage=60, must-revalidate`.
5. Confirm the response contains aggregate values only and exposes no UID, image URL, comment, GPS, point name, or source document.
6. Repeat after more than 60 seconds only if cache behavior needs confirmation; avoid repeated polling that creates unnecessary reads.
7. Review Vercel logs for missing-index/Firestore 500 errors and Firebase Usage for an unexpected read spike.
8. Stop and hold the release on HTTP 500, missing-index errors, schema drift, private fields, or unexpected usage.

No Production test data or index change is required for this verification.

## 9. Decision

**GO** to request separate approval for one Console-created composite index.  
**HOLD** for the actual index creation, Rules deployment, PR merge, Production deployment, and Production data changes until explicit owner approval.

