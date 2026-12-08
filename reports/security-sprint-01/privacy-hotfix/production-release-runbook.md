# Privacy Hotfix Production Release Runbook

## Required order

1. Reconfirm Production SHA equals live `origin/main`.
2. Review and approve hotfix PR; confirm PR #5/#6/G3-A unchanged.
3. Run Firebase Rules emulator suite.
4. Separately approve and deploy the composite index; wait for Ready.
5. Separately approve and deploy the Rules proposal.
6. Re-run Preview privacy E2E.
7. Merge only after explicit owner approval.
8. Allow Vercel Production deployment and verify deployed commit SHA.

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
