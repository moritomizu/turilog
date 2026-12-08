# Cost Impact Review

## Firestore operations

| Operation | Before | After |
|---|---|---|
| Private create | 1 write | 1 write |
| Publish | 2 reads + 2 sequential writes | 2 reads + 2 batched writes |
| Unpublish | 1 read + 1 write + 1 delete | 1 read + 1 batched write + 1 batched delete |
| Public edit | 2 reads + 2 sequential writes | 2 reads + 2 batched writes |
| Private edit | 2 reads + 1 write | 2 reads + 1 batched write |
| Delete | 1 read + 2 sequential deletes | 1 read + 2 batched deletes |

Batch was selected because the mutations are deterministic after the existing ownership/source reads; transaction retry semantics are unnecessary. Batch gives all-or-nothing writes without additional transaction retry reads.

## Living API

- Query remains capped at 500 and adds an indexed equality predicate.
- No full scan, N+1, real-time listener, Cloud Function, or scheduled task.
- Cache fresh TTL decreases from 300 to 60 seconds and removes the 3600-second stale window. At sustained traffic with no upstream Vercel cache coalescing, Firestore query executions could increase up to approximately 5x. Actual reads depend on traffic/cache hits and must be monitored.
- The composite index adds a small amount of Firestore index storage/write amplification for future public document writes.

## Other services

- Storage: no change.
- Vercel: small increase in Living route executions is possible.
- Maps: no code change; a separate lazy-load PR would reduce Maps loads.
- Fixed cost: 0 JPY expected. No new service or plan.
