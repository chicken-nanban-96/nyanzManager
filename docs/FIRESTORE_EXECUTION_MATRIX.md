# Firestore API execution inventory

Source audited: `730aaf9f1ad937b0693d0540fc82c512355e5814`. This is a source-level inventory, not proof of actual GAS deployment, real-world timings or complete dead-code elimination. Every one of the 71 gateway actions is assigned exactly once below; authentication has a separate router.

| Path class | API actions | Remaining limits |
|---|---|---|
| Targeted or indexed read | `record.get`, `record.list`, `record.page`, `record.historyPage`, `settings.get`, `operation.status`, `relation.list`, `notification.list`, `notification.settings.get`, `draft.list`, `draft.get`, `media.info`, `media.read`, `media.readNative`, `media.thumbnail.get`, `media.thumbnail.put` | Read only target or needed subset. Type index count verified; old/incomplete namespaces fall back. Page endpoints still read all rows of the requested type/target history before slicing. Media reads use native original or verified legacy range path. |
| Current projection read | `record.searchPage`, `trash.list`, `tags.get`, `benefit.list`, `view.load` | Current shared records, not old operation/conflict history; known-generation view.load returns head only. Full-history view requests intentionally read historical data. |
| Bounded conditional record mutation | `record.create`, `record.update`, `concern.append`, `concern.editEntry` | Visit, examination, note, concern, appointment, examinationPlan, calendarEvent, medicine, examinationType, appointmentPurpose; progress entry append/edit. Current native-v2 generation and supported dependency/media shapes; stale, complex, unsupported or conflicted requests retain full validation. Initial-tag creation and imports remain full. |
| Bounded personal preferences | `settings.update`, `settings.mark`, `settings.moveFavorite`, `settings.rememberSearch` | Personal settings, referenced targets/masters and replay receipts only; profile changes and excessive dependency fan-out remain full. |
| Bounded notification mutation | `notification.settings.update`, `notification.settings.reset`, `notification.mark`, `notification.markAll` | Notification preferences/inbox only; atomic commit with head; stale or oversized batch uses existing full/error path. |
| Attachment staging/inventory | `media.begin`, `media.chunk`, `media.finish`, `media.discard`, `media.upload`, `storage.usage` | Read head and media metadata only, plus owner-private staged file store. File bytes and integrity checks remain necessary. |
| Delegated owner backup/audit | `storage.auditStatus`, `backup.status`, `backup.request`, `backup.schedule`, `backup.restoreList`, `backup.restorePreview`, `backup.restorePlan`, `backup.exportManifest`, `backup.exportSnapshot`, `backup.exportOriginal` | Delegated backup control if connected. Full backup/restore integrity validation is intentional; the isolated native quick bundle has no live HTTP deployment. |
| Full validation still retained | `trash.delete`, `trash.restore`, `trash.purgePreview`, `trash.purge`, `relation.link`, `relation.unlink`, `tags.set`, `tags.merge`, `tags.remove`, `folder.remove`, `template.remove`, `benefit.use`, `plan.createRecord`, `appointment.createVisit`, `conflict.list`, `conflict.get`, `draft.save`, `draft.remove`, `draft.submit`, `note.duplicate`, `record.move`, `cat.appearance` | Remaining work: dependency changes, multi-record edits, retention/replay, private recovery and import checkpoints. Conflict list/get can be isolated; do not remove validation indiscriminately. Draft submit is legacy recovery; ordinary UI no longer uses it. |

## Owner paths

- `runScheduledNotifications`: targeted indexed source records, notifications and quota metadata; append-only atomic write, no write when no new events; older unindexed namespaces fall back.
- `session.challenge`, `session.login`, `session.me`, `session.logout`, `admin.members`: authentication store; login may include a current view. Fallback delta prefetch follows authentication.
- `initializeStep`, logical archive, full/selected restore and integrity audit: deliberately read necessary full data; do not remove.
- Native quick runner: owner-only isolated GAS test, never the live HTTP app. Actual project triggers and old public tabs not verified by source audit.

## Remaining verification gates

1. Cover additional full-validation mutations with dependency-bounded equivalents where safe, including ordinary cat/hospital/chart number, membership and classification master writes; compound creation, tags and trash mutations require independent regression.
2. Add query/commit document counts to the remaining operations and distinguish routine fallback from intentional complete integrity checks.
3. Verify new indexes are present in the actual isolated Firestore environment, and measure elapsed time using the actual GAS owner test. Existing older namespaces may lack new indexes; never claim that mocked timings establish live performance.
4. Inventory installed GAS triggers from the real project; reconcile only known owned handlers. Deploy matching client/backend only after validated backup and migration. Retain current public entry paths and rollback releases until safe retirement.

## 2026-12-25 household simplification update
- Native-v3 ordinary writes: atomic counters rather than per-row digest; old v2 must pass complete verification before conversion. Full logical archives still generate independent snapshot and media digests, and full original validation remains. Existing data not deleted.
- Quota: head-only; staging membership: requested and pending IDs only; temporary manifest: one independent CAS Firestore document, not a Drive JSON chain.
- Native media: provider SHA-256 available path avoids repeated server digest, with strict fallback and browser SHA check. Verified metadata reused in a locked request. DB-only paths do not open Drive. Session touch at one-minute intervals.
- Conflict listing and detail now query only conflict docs. Ordinary native-v3 edits use actual target revision, reject stale revisions without saving a server-side draft; a stale shared generation alone causes at most a current post-write projection. Unchanged ordinary saves do not write history/notifications/operation receipt. Local recent search history avoids server I/O; saved search conditions remain shared per user.
- Actual changes retain full history and minimal atomic operation receipt contract for reliable replay, original references and recovery. Do not replace before/after data with lossy deltas or delete existing receipts; that would impair backup/export and original retention, and these documents are already excluded from ordinary current views. Full dependency validation remains for multi-record/retention operations, not an automatic compatibility route for every ordinary write.
- Native test bundle excludes old snapshot/graph engines; legacy live/rollback source cannot be retired until cutover, verified backup and new release acceptance. Do not delete historical deployment directories or user data. Remaining gates: actual GAS V5, authenticated WebApp and iPhone measurements, compound operation coverage, verified live migration and rollback-safe retirement.
