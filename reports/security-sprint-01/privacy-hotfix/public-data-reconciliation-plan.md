# Public Data Reconciliation Plan

This plan is READ ONLY until separately approved.

## Scope

Audit at most 500 `publicCatches`, matching the current Living API cap. For each public document, read the same-ID `catches` document in bounded batches and classify:

1. source missing (orphan);
2. source `isPublic !== true`;
3. public flag missing/false/malformed;
4. owner ID mismatch;
5. allowlisted display fields or nested values differ;
6. forbidden top-level or nested fields exist, including legacy `tackleId`, coordinates, point names, internal verification data, and unexpected tackle/weather/lunar keys;
7. consistent.

## Estimated reads

- Up to 500 reads for `publicCatches`.
- Up to 500 source reads, preferably using bounded `getAll`/batched REST lookups rather than N+1 client requests.
- Maximum first-pass estimate: 1,000 document reads. This is a bounded sample, not proof of whole-collection consistency.
- No writes, deletes, Storage operations, Functions, or listeners.

## Evidence and privacy

Output only document ID, classification, differing field names, and timestamps. Do not export comments, coordinates, email, UID, profile name, or image URLs. Store the result outside Git.

## Repair proposal

- Orphan/private-source/mismatched owner: delete public copy.
- Malformed public flag: delete public copy unless the source explicitly says public; if public, regenerate from allowlist.
- Stale/forbidden fields: regenerate from the current source with the allowlist.
- Every repair requires a separate approved ID list, before snapshot, batch size, dry-run result, and rollback artifact.
- No full collection scan or automatic backfill is approved.
