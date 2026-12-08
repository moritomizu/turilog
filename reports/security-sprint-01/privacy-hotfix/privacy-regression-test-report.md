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
| `npm run check:global-seo` | ENVIRONMENT BLOCKED | Local build deliberately emits Production canonical, while script expects localhost canonical. Failure: `/ja: incorrect canonical`. This is unchanged baseline behavior, not a hotfix regression. |
| Firebase Rules emulator | BLOCKED | No approved/configured emulator test harness in this branch. Rules are a proposal and must be emulator-tested before deployment. |
| Real Firebase E2E | NOT RUN | Requires Phase S4.4 approval. |

## Covered privacy cases

- `isPublic:true` only.
- false/missing/null/string/numeric/object values are excluded.
- Exact GPS, blurred GPS, point name, group and verification fields are absent from newly generated public documents.
- Public status transition, edit synchronization, and deletion share a single batch commit boundary.
- Sync errors propagate to UI callers.
- Owner ranking still calls `getUserCatches(userId)` without public filtering.

## Remaining test requirement

Before Rules deployment, run emulator tests for public create/update without a source, private source, mismatched owner, extra field, valid owner, valid group manager, unpublish, and delete.
