# Privacy Regression Test Report

## Results

| Test | Result | Notes |
|---|---|---|
| `npm run check:privacy` | PASS | true accepted; false/missing/malformed rejected; public allowlist excludes location/internal fields; atomic source invariants checked. |
| `npm run build` | PASS | Type checking and production build completed. Existing `<img>` and environment fallback warnings only. |
| `npm run lint` | PASS with warnings | Existing `no-img-element` warnings; no errors. |
| `npm run check:i18n` | PASS | 127 leaf keys match. |
| `npm run check:taxonomy` | PASS | 0 canonical/lowercase errors. |
| `npm run check:media-soft404` | PASS | 61 articles; 0 soft-404, HTTP 500, canonical errors, or failures. |
| `npm run check:global-seo` | PASS | Rebuilt with `NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000`; Production canonical behavior was not changed. |
| Firebase Rules emulator | PASS | 22/22 cases passed against demo project `demo-tsurilogue-privacy`; no Production credentials or data used. |
| Real Firebase E2E | NOT RUN | Requires Phase S4.4 approval. |

## Covered privacy cases

- `isPublic:true` only.
- false/missing/null/string/numeric/object values are excluded.
- Exact GPS, blurred GPS, point name, group and verification fields are absent from newly generated public documents.
- Public status transition, edit synchronization, and deletion share a transaction boundary and retry on source/public conflicts.
- Sync errors propagate to UI callers.
- Owner ranking still calls `getUserCatches(userId)` without public filtering.

## Emulator coverage

- Missing/private/wrong-owner source, forbidden top-level/nested keys, and source/public field mismatch are rejected.
- Source-only unpublish/delete and half-writes are rejected without changing either document.
- Atomic publish/edit/unpublish/delete, private edit/delete, missing-copy repair, and stale-copy cleanup succeed.
- Anonymous, owner, third party, group admin/member, tournament admin, and app admin permissions are covered.
- Concurrent edit versus publish/unpublish/delete, two-device state changes, and retries preserve the invariant.
- Old sequential clients fail closed under the proposed Rules; this is a compatibility risk to monitor during rollout.
