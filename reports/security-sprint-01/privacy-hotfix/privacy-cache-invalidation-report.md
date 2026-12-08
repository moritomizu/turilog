# Privacy Cache Invalidation Report

## Application-controlled caches

| Surface | Current hotfix behavior | Maximum application-side residual |
|---|---|---|
| Owner catch list/ranking | Client Firestore query | Until client refresh/state reload; visible only to owner/authorized users. |
| Catch Embed body | Direct `publicCatches` read and explicit true check | A new read fails immediately after the atomic unpublish/delete commit. Already rendered browser content cannot be remotely erased. |
| Catch metadata | Server REST fetch with 300-second revalidation | Up to 5 minutes for title/description/image metadata; body remains unavailable. |
| Living API | `s-maxage=60, must-revalidate`; explicit true query/filter | Up to 60 seconds for aggregate values; no stale-while-revalidate window. |
| Group OG | Existing 300-second cache | Separate limited-sharing surface; not changed in this hotfix. |
| Sitemap | Does not enumerate catch IDs | No catch-specific residue. |

## Invalidation decision

No new cache service or Functions hook is added. Individual Embed content is protected by direct document existence/public checks. Living aggregates use a short bounded TTL. Catch metadata revalidation remains 300 seconds because it exposes only the previously published summary and changing the shared metadata fetch helper would broaden risk.

Search engine caches, browser history/screenshots, social previews, and third-party copies are outside application control. Removal requests may be necessary after a real incident.
