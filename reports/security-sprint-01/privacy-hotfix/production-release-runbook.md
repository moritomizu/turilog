# Privacy Hotfix Production Release Runbook

## Required order

1. Reconfirm Production SHA equals live `origin/main`.
2. Review and approve hotfix PR; confirm PR #5/#6/G3-A unchanged.
3. Confirm the 22-case Firebase Rules emulator suite remains green.
4. Separately approve and deploy the composite index; wait until it is Enabled/Ready.
5. Merge only after explicit owner approval and allow the new transaction-capable app to reach Vercel Production; verify the deployed commit SHA.
6. Smoke-test read-only paths, then separately approve and deploy the new Rules. App-first is required because the new app works with old Rules, while old sequential clients fail closed under new Rules.
7. Re-run the approved dedicated-account privacy E2E and monitor errors/usage.

## Exact index procedure (not executed)

1. Reconfirm the intended Firebase project is `funelog-4b3dc` and capture the current index list in Console/CLI.
2. Review the repository diff for `firestore.indexes.json`; the required composite index is `publicCatches`: `isPublic ASC`, `caughtAt DESC`.
3. After owner approval, run `firebase deploy --only firestore:indexes --project funelog-4b3dc` from the reviewed commit.
4. Wait for the Firebase Console status to become Enabled/Ready. Never remove the `isPublic` predicate as an index fallback.
5. Verify the Preview Living endpoint before proceeding to the app and Rules rollout.

## Production smoke tests

- Existing public Embed remains visible.
- Private/missing Embed remains unavailable.
- Living endpoint returns the unchanged response schema and `Cache-Control: public, s-maxage=60, must-revalidate`.
- Owner catches and rankings load; ranking includes private owner records.
- Publish, edit, unpublish, and delete are not exercised on real-user data. Use only a separately approved dedicated test record.
- Check Vercel errors and Firestore read/write/index usage for 30–60 minutes.

## Rollback

- App: Vercel Instant Rollback to `e34b71b...` if the hotfix is first release, or to the immediately preceding approved Production SHA.
- Rules: redeploy the captured prior rules file only with owner approval.
- Index: do not delete during emergency rollback; unused index is safe and deletion offers no immediate recovery benefit.
- Data: the hotfix performs no migration. If an E2E batch fails, Firestore commits neither half.

## Release blockers

- Index not Ready.
- Rules tests not run/passing.
- Preview Living endpoint returns missing-index error.
- Any orphan public document in the dedicated E2E.
- Production and `origin/main` mismatch.
