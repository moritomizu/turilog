# Phase S4.4 Privacy E2E Execution Plan

## Preconditions

1. Owner approves Preview deployment and the temporary Authorized domain.
2. Composite index reports Ready in the target Firebase project.
3. Proposed Firestore Rules pass emulator tests and deployment is separately approved, or the E2E explicitly records that old Rules remain active.
4. Use the existing dedicated test account only.

## Cases

1. Create one private catch without image/location/tournament/group.
2. Confirm owner list and “My catch rankings” include it.
3. Confirm another account and anonymous session cannot read source ID or Embed.
4. Publish it and confirm source/public document IDs match and public document keys equal the allowlist.
5. Confirm Embed and Living aggregate availability after cache expiry.
6. Edit fish, size, comment, and tackle; confirm source/public update together.
7. Simulate a denied public write in an isolated emulator/Preview fixture and confirm neither half commits.
8. Unpublish; confirm source becomes private and public document disappears in the same observed operation.
9. Confirm Embed body is unavailable immediately and Living aggregate is corrected within 60 seconds.
10. Re-publish, then delete; confirm both documents disappear and no Storage object is created.
11. Log out and remove the temporary Authorized domain.

## Stop conditions

Stop on any unexpected collection write, public appearance before explicit publish, orphan public document, owner mismatch, forbidden field, Rules denial for a valid flow, or modification of real-user data.
