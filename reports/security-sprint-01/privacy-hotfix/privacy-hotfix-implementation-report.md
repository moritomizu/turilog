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
- Publish/unpublish, public catch edit synchronization, and catch deletion use one Firestore write batch for `catches` and `publicCatches`.
- Public-copy sync failures are no longer swallowed.
- Rules proposal ties public document create/update to the post-batch source catch via `getAfter`, verifies the source is public, verifies write permission, and limits top-level keys.
- Composite index proposal covers `publicCatches(isPublic ASC, caughtAt DESC)`.
- `/ranking` is labelled “自分の釣果ランキング” / “My catch rankings”; it continues to include the owner's public and private catches.

## Lifecycle behavior

- Private create: one write to `catches`; no public document.
- Private to public: one batch, one source update plus one public set.
- Public to private: one batch, one source update plus one public delete.
- Public edit: source and allowlisted public copy update in one batch.
- Public/private delete: source and possible public copy delete in one batch.
- A failed batch commits neither half, so retry is idempotent by document ID.

## Out of scope

- Production Rules/index deployment, data reconciliation, Production E2E, main merge, Production deploy.
- ROUTE-01: `/catches/[catchId]` does not exist; its 404 is an unimplemented route, not a privacy-aware detail route.
- MAP-01: edit page mounts `MapPicker` unconditionally and loads Maps in its effect. Recommended separate PR: user-triggered mount/dynamic import. No Maps change is included in the privacy hotfix.
