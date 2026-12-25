# Phase S4.3.2-B — Composite Index Deployment Report

Date: 2026-12-08 JST  
Firebase project: `funelog-4b3dc`  
Database: `(default)`  
PR: #7 / validation code head `577e14710468d411375228c572ed9f864104b715`

## 1. Authorized production change

The only Production Firebase change was creation of this composite index through Firebase Console:

| Collection | Query scope | Fields | Index ID | Final status |
|---|---|---|---|---|
| `publicCatches` | COLLECTION | `isPublic ASCENDING`, `caughtAt DESCENDING`, implicit `__name__ DESCENDING` | `CICAgJiUpoMK` | Enabled |

The target project and `(default)` database were reconfirmed before creation. The index was absent before the operation. The Console showed `Building`, then `Enabled`; Enabled was confirmed at **2026-12-08 14:10 JST**. No billing-plan prompt appeared.

No Rules, Authentication, Storage, application data, billing setting, branch, merge, or Production application deployment was changed.

## 2. Index inventory before and after

### Before

| Collection | Scope | Fields | Index ID | Status |
|---|---|---|---|---|
| `catches` | COLLECTION | `userId ASCENDING`, `caughtAt DESCENDING`, implicit `__name__ DESCENDING` | `CICAgOjXh4EK` | Enabled |

### After

| Collection | Scope | Fields | Index ID | Status |
|---|---|---|---|---|
| `catches` | COLLECTION | `userId ASCENDING`, `caughtAt DESCENDING`, implicit `__name__ DESCENDING` | `CICAgOjXh4EK` | Enabled |
| `publicCatches` | COLLECTION | `isPublic ASCENDING`, `caughtAt DESCENDING`, implicit `__name__ DESCENDING` | `CICAgJiUpoMK` | Enabled |

The existing `catches` index remained Enabled. No existing index was deleted or modified.

## 3. PR #7 Preview validation

Validated Vercel deployment:

- Deployment ID: `FmgTYynda4aDeUEMQYVhhhJauugj`
- Deployment domain: `turilog-8w61b4dj7-moritomizu-s-projects.vercel.app`
- Source: `codex/privacy-hotfix-public-data`
- Source commit: `577e14710468d411375228c572ed9f864104b715`
- Vercel state: Ready

| Check | Result | Evidence |
|---|---|---|
| Living API after index enablement | PASS | `/api/media/live-data` returned the existing aggregate JSON schema instead of the prior error. Observed payload: `totalCatches`, `averageSize`, `maxSize`, `popularFish`, `popularArea`, `popularTimeRange`, `latestUpdatedAt`. |
| Missing-index error | PASS | Before Enablement the route returned `{"error":"現在データを取得できません"}`; after Enablement it returned aggregate JSON. No missing-index error remained in the browser response. |
| Explicit public condition | PASS (code boundary) | The Preview source query uses `isPublic == true`, then applies `isExplicitlyPublic` after normalization. A successful aggregate response does not prove historical copies are consistent with their source documents. |
| Response minimization | PASS | Runtime payload contained aggregate values only; no UID, image URL, comment, GPS, point name, or source document was returned. |
| Response compatibility | PASS | Response keys match the existing `LiveDataResponse` contract. The observed result had zero qualifying catches for the default 30-day window, which is a valid response rather than an error. |
| Cache setting | PASS (code inspection) | The route returns `Cache-Control: public, s-maxage=60, must-revalidate`. Direct unauthenticated shell header inspection was blocked by Vercel SSO, so this header result is from the exact deployed source rather than a raw external response capture. |
| Media article | PASS | `/ja/media/how-to-write-fishing-diary` rendered successfully on the exact Preview, including the Living Component and normal page content. |
| Existing public Catch Embed | PASS | One existing `isPublic: true` document was selected READ ONLY in Firebase Console and its `/ja/embed/catches/{id}` Preview route rendered the expected catch card. The document ID and personal fields are intentionally omitted from this report. |

The media article displayed a previously cached/fallback Living block while the unfiltered API returned the current default-window aggregate. This is consistent with separate page/data cache paths and is not treated as proof that all historical public data is reconciled.

## 4. Firestore read estimate

- Index creation performs a managed index backfill; it does not add application document reads, writes, or deletes.
- Each Living API cache miss runs one bounded `publicCatches` query with a limit of 500. Billable reads depend on matched/scanned result behavior and Firestore billing rules; the exact count was not available from the browser session.
- The successful observed default-window response contained zero qualifying records after filtering. This is not enough to infer the number of documents read before in-process filtering.
- The 60-second shared-cache policy is unchanged. No listener, N+1 query, Cloud Function, or scheduled task was added.

## 5. Cost Impact Review

| Item | Impact |
|---|---|
| New fixed cost | 0 JPY |
| Firestore document writes/deletes | No application document change |
| Composite-index storage | One additional entry per eligible indexed document; exact bytes depend on Production cardinality and field sizes |
| Future write amplification | Each qualifying `publicCatches` write must maintain one additional composite-index entry |
| Initial backfill | Firebase-managed one-time index build; no application data mutation |
| Storage bucket | No change |
| Cloud Functions | No change |
| Vercel | Read-only Preview requests only; no Production deployment |
| Paid services / plan | No addition or plan change |

## 6. Git and environment preservation

- `origin/main` and Production base remained `e34b71bab7f08196d586a712b4598c118dfe326a` at execution pre-check.
- PR #5, PR #6, PR #7, G3-A, main, and Production were not merged, reset, rebased, deleted, or deployed.
- The Privacy Hotfix application code was not changed in this phase. Only this deployment report and the previously prepared preflight report are intended for the approved documentation-only PR commit.
- No secret, environment variable, service-account material, document ID, exact location, or personal information is recorded in these reports.

## 7. Residual risk and decision

Historical `publicCatches` reconciliation remains unexecuted. In particular, an orphaned public copy or a copy whose source catch is now private/deleted can still carry `isPublic: true`; the new index and successful API response do not establish full public-data consistency.

**Phase S4.4: GO** for the separately approved, bounded re-E2E plan after the documentation-only PR update.  
**Production merge/deployment: HOLD** until owner approval, Rules/application rollout sequencing, and the planned reconciliation audit are reviewed.

