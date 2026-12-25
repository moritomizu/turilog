# Cost Impact Review

## Firestore operations

| Operation | Before | After |
|---|---|---|
| Private create | 1 write | 1 write |
| Publish | 2 reads + 2 sequential writes | preflight reads plus transaction reads; 2 atomic writes |
| Unpublish | 1 read + 1 write + 1 delete | transaction reads; 1 atomic write + 1 delete |
| Public edit | 2 reads + 2 sequential writes | transaction reads; 2 atomic writes |
| Private edit | 2 reads + 1 write | transaction reads; 1 write and stale-copy delete when present |
| Delete | 1 read + 2 sequential deletes | transaction reads; up to 2 atomic deletes |

Transactions are limited to lifecycle methods whose pre-read can race with another device. A conflict may retry and repeat its reads; normal uncontended operations commit once. Rules add approximately two unique dependent-document lookups for the source/public pair, with optional user/group/tournament authorization lookups. This remains below Firestore's per-operation and multi-document access-call limits in the tested permission matrix.

## Living API

- Query remains capped at 500 and adds an indexed equality predicate.
- No full scan, N+1, real-time listener, Cloud Function, or scheduled task.
- Cache fresh TTL decreases from 300 to 60 seconds and removes the 3600-second stale window. At sustained traffic with no upstream Vercel cache coalescing, query executions may increase by up to approximately 5x; actual reads were not measured and depend on traffic/cache hits.
- The composite index adds a small amount of Firestore index storage/write amplification for future public document writes.

## Other services

- Storage: no write/delete change. Existing catch download URLs may remain usable by authenticated users after unpublish because catch images are not deleted; public browser/third-party caches are outside Firestore control.
- Vercel: small increase in Living route executions is possible.
- Maps: no code change; a separate lazy-load PR would reduce Maps loads.
- Fixed cost: 0 JPY expected. No new service or plan.
