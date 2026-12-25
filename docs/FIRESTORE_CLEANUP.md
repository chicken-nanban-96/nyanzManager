# Firestore migration cleanup

## Applied
- Remove unreachable auto/manual new-draft UI and no-op edit hooks; retain recovery of previously saved drafts and conflict handling without deleting data.
- Native quick GAS builds only the shared snapshot validator/naming functions, not the old snapshot journal, backup engine or smoke entry points. Legacy migration/restore source is retained separately.
- Single attachment metadata read uses head + selected document in one batch; check actor access before using cached document. Existing legacy API falls back to its original path.
- Skip whole-record attachment name/access walks when no original is added or no media exists. Reuse quick-test environment within one execution.

## Still required
- Standard commands still reconstruct the complete snapshot and read all history/operation documents; redesigning partial mutations requires preserving validation, replay, notifications and full/selected restore contracts. Do not claim per-record read performance until measured.
- Existing drafts recovery, legacy frontend compatibility, public historical releases, and owner maintenance triggers require a separate audit. Do not delete user data or rollback versions before verifying actual use.
- No live deployment or owner-GAS change in this commit.

### Native indexed head groundwork
New isolated native namespaces use a versioned document-count and SHA-256 accumulator over IDs and values. A full export still calculates the logical snapshot SHA-256, and full reads validate the accumulator. Existing native-v1 namespaces retain their prior format. Relationship and notification lookup keys are written atomically with the documents. This is groundwork for bounded writes; the gateway has not yet enabled them.

### Bounded record writes and single-read archive
Native-v2 ordinary independent visit, examination and note create/update uses only the target, necessary master records, operation receipt and indexed relation/notification checks. One atomic commit includes history, notification and replay receipt. Compact view deltas avoid rebuilding the whole client view on the server. Mock checks at 100/1000 visits: visit update 13 reads, note create 29, note update 10, detail 2. Older clients, linked records, changed attachment sets, stale generations, initial-tag/bulk import and complex mutations use the full safe path. Current-only read APIs avoid old histories and operation receipts. Logical backup/migration now obtains snapshot and inventory under a single journal lock/read. Full integrity validation and logical archive SHA-256 remain mandatory. Real GAS speed and live deployment have not been verified.

### Quick trial cleanup
Keep only the native rehearsal runner in its generated bundle. Avoid repeated detail reads and unnecessary operation.status lookups on first execution; persist an in-flight operation marker and check its receipt only when resuming. Stop an orphan quick-test trigger if its state is missing. The workflow now produces a separately named, tested, owner-only native quick package. The package does not deploy the live app.

### Editor cleanup
Removed old draft form serialization/cloning, restoration, draft submit wrapper and sample-image controls/handlers from ordinary editor source. Existing saved draft values remain private and accessible read-only for manual recovery; no user records are deleted. Fixture originals remain supported by isolated tests, not by insertion buttons.

### Current client protocol
Removed legacy two-request view/draft fallback, fallback retries on schema rejection, and client draft mutation/submit wrappers. A refresh now accepts only a single generation-consistent view or verified not-modified reply. Saved legacy draft values remain available read-only. Old incompatible servers must be paired with their old client; the new client does not silently downgrade.

### Broader bounded saves
Extend the same dependency-limited native write path to independent concern, appointment, examination plan, free calendar event, medicine, examination type and appointment purpose records. Preserve existing rank rules, notify only shared visible types and append concern status timeline deltas. Attachment-set changes, linked records, tagged creations and multi-record commands still take validated fallback paths.

### Import checkpoint separation
The first full regression identified a genuine dependency: large multi-attachment import used the old draft storage API as a private checkpoint. Preserve this required durability path with an explicitly scoped importCheckpoints adapter, input shape and owner-specific attachment checks; hide migration checkpoints from old-input recovery. Ordinary editor draft writes remain removed. Legacy server recovery contracts continue to be tested directly without a current-client draft editor. Tests now reject incompatible/mixed view generations without redundant retries.

### CSS and trigger cleanup
Removed 12 obsolete CSS rules (old fixed cat IDs, unused buttons/labels and attachment selectors), preserving dynamic color, shape, photo positioning and indentation classes. The owner-only quick rehearsal now removes superseded and duplicate rehearsal triggers even after completion/error and exposes a read-only trigger inventory. The old live maintenance installer reconciles only its own known backup/notification trigger names; paused legacy backup triggers self-remove. Other handlers are never deleted by these functions. Actual installed GAS triggers have not been inspected because the runtime is not connected.

### Attachment transport isolation
Native upload staging, chunk/finish/discard and capacity checks now query only HEAD and committed media metadata; no records, histories, operations or unrelated private data are reconstructed. The quota inventory is internal, hash-checked, and staged uploads remain actor-owned. Tests assert one document read per staging API with no committed media at both 100 and 1000 visit records. Record saves that change attachments still use the safe full validation path until bounded attachment mutation is separately verified.

### Bounded linked-record validation
For ordinary edits with indexed active relations, load their actual partner documents and required cat/member records and run the existing business model against those dependencies. Limit relation fan-out to 30; unsupported/inconsistent dependencies, validation failures and genuinely compound actions retain the safe full path. Regression covers a linked visit/concern edit at 100 and 1000 visits and verifies the original relation survives the commit.

### Attachment removal and replacement
Bounded ordinary edits can now remove or replace attachments without reading the full journal. The verified history before-image retains every removed original and its shared access. New originals alone extend the inventory; a compact client media-prune hint removes metadata only when no current projection or private recovery reference remains. Regression checks preservation of all original bytes and visibility of current metadata after replacement/removal at 100/1000 records. No physical deletion is performed.

### Native build dead-path guard and publication inventory
The isolated native build excludes legacy visit fast-path routing and legacy snapshot backend cache setup/wrappers; old Drive adapters remain in their own build for migration and rollback. Build checks reject reintroduced old snapshot engines, obsolete editor actions, draft submit wrappers and two-call legacy downgrade. Public deployment tree audit at `cca97f6c7934307c7ab278766760a5dc60c9e01d`: 29 historical live release directories (including live-2f8b440-33), 5 connected test releases; `connected/live/index.html` plus start-v3 through start-v6 and release.json point to live-2f8b440-33; connected test entry and manifest point to 071b9735332880a0844352a2e6d830c46017c75d9f1e091122fa7f9aa32. The live service worker has no fetch/cache handler. These historical directories are not included in the current entry's runtime. Do not remove them while this is the active release: old tabs/direct links and rollback retention are not provably unused. Archive cleanup is a separate release operation after the new build is deployed and verified.

### All-cat attachment and relation dependencies
An indexed cat-master lookup now supplies the full cat scope only when needed for canonical attachment naming or linked-record validation. A count check against the native head makes older unindexed test namespaces fall back safely rather than validate against incomplete cat data. A new regression exercises an all-cat note with an original at both 100 and 1000 visits.

### Notification isolation
Notification list/preferences and ordinary notification mutations use only notification inbox/preferences and the head. The existing notification business rules are shared by both execution paths. Changes are atomically committed with the native integrity head; compact responses carry only the actor's notification projection. Before fallback delta prefetch, authenticate the session to avoid expensive reads for invalid sessions. No live deployment in this change.

### Targeted read endpoints
Record list/page now reads only the requested record type via a type lookup; old namespaces without a complete type index safely fall back by comparing the head record count. List/page preserves existing sorting and page-generation/byte limits (pagination still reads all rows of the requested type, not server-side limit). Personal settings read head plus one document; draft list/get and related-record listing use their own subset, retaining actor isolation and deleted-record checks. No unrelated record or history read in the indexed route.

### Scheduled notifications without historical reads
The owner notification tick now loads only indexed notification-source record types, preferences/inbox and media metadata for quota alerts. Missing type indexes fall back safely. New notifications append atomically with the integrity head, while unchanged ticks perform no writes; the request-scoped schedule read is reused for the write. Existing notification deduplication, configured preferences and quota alerts remain unchanged. Regression compares a forced quota alert and repeated no-op at 100/1000 visits.

### Personal settings writes
Ordinary display/preferences, favorite/pin, favorite ordering and search history changes now use the existing notes model with only personal settings, replay receipts and referenced master/target records. Native commit updates the settings row, operation receipt and head; compact delta updates the personal settings and notes generation. Profile photo changes retain the full validated media path. Regression exercises the current connected client at 100/1000 records.

### Concern progress entries
Append/edit progress entries now reuse the native single-record mutation path and preserve their original replay signatures. They load the concern and relevant original metadata, append history, notify the other member and commit atomically. Entry edits do not need related-record validation because they do not change the concern's cat scope or relationships. Attachments use the same staged-media and before-image safeguards; conflicts retain full validation. Regression exercises append and edit with the current client at 100/1000 visits.

### Bounded backup continuation and old trigger cleanup
Native migration and scheduled backups persist a capture cursor, skip completed prefixes between steps, and verify all earlier receipts before publishing completion. Sequential integrity verification skips repeated prefix reads on intermediate steps; final verification still checks all receipts. Recovery verifies the archive before starting and again before completion, and each restored original remains hash-checked. Reuse existing immutable JSON reads instead of reading the same value twice. Include notes in the selected-restore catalogue. Native activation additionally removes obsolete optimization, record-trial resume, and migration triggers; the old optimization lock checks the backend before mutation. Old source readers remain available for explicit pre-activation migration. No production data is modified by these changes.

### Cross-path I/O review (2026-12-26)
Emergency migration candidate retains prior checkpoint/namespace and verifies frozen source head; reuses pinned archive instead of repeatedly reconstructing the old Drive journal. Provider checksum is used with strict fallback; final source/target/backup comparison remains mandatory. Keep the tested emergency build separate from subsequent changes during the owner migration. Routine source review: native ordinary edit uses target/dependency rows and compact delta; original display reuses request-scoped head/media lookup, provider checksum and browser digest; unchanged refresh reads generation only; staging uses CAS manifest; scheduled notifications use indexed sources and quota counters. Existing 100/1000-row regression assertions cover the primary routes. Found backup ZIP original export repeatedly reconstructed unrelated logical snapshot groups for each chunk. Original export now checks immutable manifest and complete receipt, media metadata/digest and exact requested original digest; full ZIP manifest/snapshot/end-to-end client validation still checks complete logical snapshot. Added exact archive text-read regression. Remaining full reads: explicit integrity/activation, rare complex commands, type-wide pagination and trash response current view, per-step archive reconstruction and per-chunk original reading (range/export redesign requires separate verification). Actual owner runtime and all edge-case I/O are not established by mocked tests.
