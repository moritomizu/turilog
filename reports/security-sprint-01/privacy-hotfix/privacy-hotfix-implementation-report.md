# Privacy Hotfix Implementation Report

Date: 2026-12-08 JST  
Base: Production / `origin/main` `e34b71bab7f08196d586a712b4598c118dfe326a`  
Branch: `codex/privacy-hotfix-public-data`

## Changes

- Living API requires `isPublic == true` in the Firestore query and again after normalization.
- Missing, false, string, numeric, null, and malformed visibility values normalize to private.
- Living API output remains aggregate-only; normalization no longer retains `pointName`.
- CDN caching changes from 5 minutes plus 1 hour stale to 60 seconds with mandatory revalidation.
- Public catch documents are created from an explicit allowlist. Exact coordinates, blurred coordinates, point name, groups, tournaments, proof data, anomaly data, and internal eligibility are not copied.
- Publish/unpublish, public catch edit synchronization, and catch deletion use a targeted Firestore transaction for `catches` and `publicCatches`. A transaction is used only where a pre-read can race with another device; private creation remains a single write.
- Public-copy sync failures are no longer swallowed.
- Rules tie public document create/update to the post-transaction source catch via `getAfter`, verify the source is public and writable, and validate both top-level and nested allowlists.
- Source writes are bidirectionally guarded: a public source must have a matching public copy after commit, while private/deleted sources must not leave one behind.
- Public comment disclosure is shown before enabling sharing. `tackleId` is no longer copied; tackle, weather, sea-temperature, and lunar data are rebuilt field-by-field.
- Composite index proposal covers `publicCatches(isPublic ASC, caughtAt DESC)`.
- `/ranking` is labelled “自分の釣果ランキング” / “My catch rankings”; it continues to include the owner's public and private catches.

## Lifecycle behavior

- Private create: one write to `catches`; no public document.
- Private to public: one transaction, one source update plus one public set.
- Public to private: one transaction, one source update plus one public delete.
- Public edit: source and allowlisted public copy update in one transaction; a missing copy is repaired.
- Private edit: source update plus stale public-copy deletion in one transaction.
- Public/private delete: source and possible public copy delete in one transaction.
- Conflicts retry against fresh reads; a denied or exhausted transaction commits neither half. Repeating the same state change is idempotent by document ID.

## Out of scope

- Production Rules/index deployment, data reconciliation, Production E2E, main merge, Production deploy.
- ROUTE-01: `/catches/[catchId]` does not exist; its 404 is an unimplemented route, not a privacy-aware detail route.
- MAP-01: edit page mounts `MapPicker` unconditionally and loads Maps in its effect. Recommended separate PR: user-triggered mount/dynamic import. No Maps change is included in the privacy hotfix.
