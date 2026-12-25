# Admin Growth Dashboard V1.0

- Admin entry: `/ja/admin/growth` (also linked from Admin TOP and user grants).
- Read-only dashboard using the existing Firebase Authentication/Firestore server service account.
- No changes to Firestore/Storage rules, subscriptions, existing posts, or Catch Intelligence grants.
- Admin API verifies Firebase ID token and the existing admin policy on every request before querying data, including cache hits. Existing `tester` is an administrator tier; ordinary users with individual Premium/Group Pro/Organizer grants are not administrators.
- Optional server-side `GROWTH_ADMIN_UIDS` (comma-separated) narrows analytics to a subset of existing admins. Recommended when separating operators from testers.
- Optional server-side `GROWTH_INTERNAL_UIDS` (comma-separated) excludes staff/boat pilot accounts such as MCL3 by default; existing tester and configured admin UIDs are also excluded. Toggle to include them. Set the actual MCL3 UID in deployment configuration; never guess based on display name.

## Data definitions and constraints

- Registered profiles = existing Firestore users with profiles, not all Auth-only accounts. Canonical account creation date and latest sign-in date use Auth lookup (read-only, limited fields); the runtime service account needs `firebaseauth.users.get` and the Identity Toolkit scope. If not available, use separately recorded Auth creation/last-sign-in metadata, never legacy overwritten `createdAt`. Unknown is disclosed, not counted as zero. Latest sign-in is not daily/monthly active usage.
- Login saves canonical Firebase Auth registration and last sign-in metadata, and does not replace existing acquisition data with later visits. No bulk production migration.
- Catch counts reflect surviving catch documents, at createdAt (posting date), not caughtAt. The actual posting account gets credit (`postedByUserId`, falling back to `userId`); proxy received and proxy posted are separate in detail. Unknown dates/orphan profiles are disclosed.
- Time windows: inclusive JST calendar dates including today (30/60/90 days); retention cohorts use registrations in the latest 90 JST days, including only accounts that have completed the 7-day or 60-day observation interval. Rates are based on surviving posts. No historical activity/event history is reconstructed.
- Distribution by source uses stored UTM source/ref. Legacy overwritten or missing data cannot be recovered. Not a verified first-touch attribution report.
- Per-user group/tournament memberships reflect active status; AI report counts reflect saved records rather than every AI invocation. If bounded lookup fails, display unavailable.
- Public posts open the existing public embed page only; private records expose basic fish/date/size and sharing status, never exact coordinates, images, private free-text, safety info, grants, or private Catch Intelligence data. No write/edit/delete in the analytics API. User IDs are handed between admin pages through session storage, not page URL parameters. Normal admin full-page entry does not load the existing third-party analytics script.
- Private no-store HTTP responses; data projections cached for about one minute **server-side only**, after permission checks. Each fresh snapshot reads at most 3,001 projected users and 15,001 projected catch documents. If over the V1 bounds, fail explicitly rather than return inaccurate partial counts. User grant list now paginates and bounded substring search reports limits. Move to incremental daily summaries/indexed queries at higher volumes.

## Verification
- `npm run test:growth` has synthetic fixtures for calendar boundaries, proxy attribution, missing historical dates, cohort maturity, internal accounts, search/filter, allowed fields, admin gate, optional allowlist, protected API responses, and missing user.
- `npx tsc --noEmit --incremental false`; `npm run build`.
- Before production merge, verify on a Vercel preview with real Firebase configuration: admin vs non-admin, service account Auth lookup availability, exact grant search, user detail/public post link, date sample against Auth console, 30/60/90 tabs, and MCL3 exclusion setting. No production data mutation necessary.
- Existing application framework dependency updates, full event instrumentation (DAU/WAU/MAU), deleted-event history, and incremental aggregation are separate future work.
