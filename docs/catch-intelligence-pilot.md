# Catch Intelligence Pilot / MCL3・TaPiYoTa
## Access and purpose
- App route: /ja/catch-intelligence. Existing Firebase Auth + admin claim or tester plan (owner only). No anonymous or cross-account access; no public catch-report page.
- MCL3 (マダイ/タイラバ、50cm以上), TaPiYoTa (クロダイ/チニング、45cm以上) as initial fixed cohorts, not representations of confirmed real catches.
- One record per field/JST date/slot; collect captain-reported boat total or personal total, not both for a single record. Zero catches are valid. Past dates can be added manually.
- No precise location, guest identity, photos, or actual API-generated text. No existing catches are modified. Review notes must not contain PII or secret spots.
- Effort = sum of minutes each angler actually fished, including zero-catch time and excluding travel/breaks. Missing is null and blocks all related CPUE. Tide direction records reflect tide level (not necessarily current).
- Missing size data distorts measured large-fish rates; bounds include unmeasured fish. Not a confidence interval.
- Year-over-year month-to-date uses identical day cutoffs; one-field/source/slot filtering. Tide standardization requires all selected trips have complete tide exposure and >=3 trips with nonzero exposure in each direction in each period. That floor does not establish statistical significance.
- Evaluation forms preserve analysis snapshot + record IDs/revisions and known/new/verify/incorrect rating. This does not train any model or call outside services. JSON export includes the operator's raw records and ratings: keep private.
- Production path: `users/{uid}/catchResearchTrips/{field_date_slot}` and `users/{uid}/catchResearchReviews/{reviewId}`; actor must own the account and be a tester or admin. Missing production rules fail closed. Existing Firestore paths unchanged.

## Release checklist
1. Check Vercel preview build and noindex. Confirm the Firebase project ID with the operator; compare live Firestore rules with the pre-change repository version. If live differs, integrate ONLY the new pilot rules rather than overwrite unrelated changes.
2. Deploy Firestore rules to the verified project (not storage): `firebase deploy --only firestore:rules --project <verified-project-id>`. Do not weaken auth or publish records. Verify production app access and saving/deleting a clearly identified test record with a pilot account; do not insert fictional real catches. Use an approved test account or emulator for synthetic data.
3. Share logged-in pilot URL with the operators; ensure tester/admin access. No public navigation or index until real-data validation and public-report privacy design.
4. Import and compare historical records with permission; don't fill missing denominators by inference. Next phase connects AI to aggregate evidence only after validating real-data quality.
5. Tests: `node scripts/test-catch-research.mjs` (Node version supporting type stripping, e.g. Node 24). For rule tests, install `firebase-tools@14` and `@firebase/rules-unit-testing@3` in a separate test environment compatible with SDK 10; run `firebase emulators:exec --only firestore --project demo-tsurilogue-catch-research "node scripts/test-catch-research-rules.mjs"`. Never use the real project for these tests.
