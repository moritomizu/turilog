# Phase S4.3.1 Final Hardening Report

Date: 2026-12-08 JST  
Base: PR #7 remote head `70b6995946d9cc402d9a33cd7a2ccd28d3254329`  
Production base: `e34b71bab7f08196d586a712b4598c118dfe326a`

## Emulator environment

- Firestore Emulator only, bound to `127.0.0.1:8080`; Emulator UI disabled.
- Hard-coded demo project: `demo-tsurilogue-privacy`. The runner refuses a non-demo project ID.
- Local Temurin JDK 21 was placed under `/tmp`; no system Java, service account, Production environment, or real data was used.
- Development-only dependencies: Firebase CLI and Rules Unit Testing.

## Rules result

22 tests passed, 0 failed. The suite verifies source/public bidirectional integrity, nested allowlists, optional-field compatibility, atomic lifecycle operations, denied half-writes, permission compatibility, fail-closed legacy behavior, and concurrent state changes.

| Actor | Own source | Third-party source | Explicit public copy | Malformed/private public copy |
|---|---:|---:|---:|---:|
| Anonymous | Denied | Denied | Read | Denied |
| Owner | Read/write | Denied | Read/write when consistent | May inspect/delete own copy for recovery |
| Third party | Denied | Denied | Read | Denied |
| Group member | Existing limited access retained | Denied outside membership | Cannot arbitrarily publish | Denied |
| Group admin | Existing managed-source write retained | Denied outside managed group | Consistent atomic write only | Recovery only when authorized |
| Tournament admin | Existing managed-source write retained | Denied outside managed tournament | Consistent atomic write only | Recovery only when authorized |
| App admin | Existing admin access retained | Existing admin access retained | Consistent write/recovery | Inspect/recover |

## Concurrency result

- Edit versus unpublish/publish/delete: PASS; transaction conflicts retry against current source state.
- Two-device public state changes: PASS; last successful transaction leaves one consistent state.
- Same-operation retry: PASS; fixed document IDs make publish/unpublish/delete idempotent.
- Missing public copy while source is public: PASS; a public edit rebuilds it from the allowlist.
- Stale public copy while source is private: PASS; a private edit removes it.

## Nested public allowlist

- `tackle`, `weather`, `seaTemperature`, and `lunar` are rebuilt from explicitly named fields.
- `tackleId` and unexpected nested keys are excluded and rejected by Rules.
- `userId` is retained for source/owner integrity; image URL, public name/avatar, and comment are retained for Embed compatibility.
- The sharing UI now explains that the photo, comment, catch facts, environmental/tackle details, and public profile are visible when enabled.

## Cache and Storage

- Living API aggregate: up to 60 seconds application-controlled cache residue.
- Catch metadata: up to 300 seconds; Embed body performs a fresh public-document check.
- Catch image objects are not deleted on unpublish/delete. Storage Rules permit catch-image reads only to authenticated users, but an already received download URL or third-party cache cannot be remotely erased. Storage cleanup remains a separate approved lifecycle fix.

## Compatibility and residual risk

- Old clients that perform source/public writes sequentially are rejected by new Rules. Rollout must therefore be index first, new app second, Rules last.
- Existing malformed/orphan public copies are not migrated. A separately approved bounded reconciliation (maximum 500 public copies plus same-ID sources, estimated maximum 1,000 reads) is still required.
- No Production Firebase settings, Rules, indexes, data, main branch, or deployment were changed in this phase.

## Decision

GO for PR review and a separately approved staged Phase S4.3.2 rollout. Production remains HOLD until the index is Ready, Preview is green, app/Rules sequencing is approved, and dedicated-account E2E is authorized.
