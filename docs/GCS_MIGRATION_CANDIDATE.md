# Cloud Storage candidate: no deployment, no real-data mutation
Base: ver.55 metadata correction 7110933b3551b5b9325ad806ac0e423aada7933f. Abandon the separate Drive-consent experiment. Keep the existing OIDC login, records, histories, settings and Firestore namespace. Owner-only migration: inventory the media documents, copy originals in bounded resumable ranges, independently verify each destination SHA-256, preserve the old Drive originals, then atomically change only media raw.key references and the native-v3 head generation. Limit cutover to 449 originals per transaction (current household is well below that; otherwise stop and design a staged cutover). Object key is gcs- plus a SHA-256 of the existing stable ID, old raw key and digest. Object names contain no patient details. A new original must be create-only; bucket and signer private; no service account key. A signed URL is a short-lived bearer credential, not public access; do not log or store it in browser persistence.

## Cost controls
Read-only folder inventory on 2026-12-28: 88 media-like files (1,167,384,410 bytes, largest 388,281,698); 1,389 JSON files excluded. This is an upper bound on referenced originals, not a Firestore reconciliation. No original bytes were downloaded. Free tier North America eligible regions aggregated; 5 GB-month, 100 GB outbound to eligible destinations, 5k A / 50k B operations. Budget alerts are not hard caps. Test bucket only synthetic media; 1 GiB storage and 5 GiB monthly transfer reservations shared across regions; no tests in real cloud without setup. Production provisional 20 GiB storage and 80 GiB URL issuance byte reservations, before cost comparison and user confirmation. Signed URL replay, range requests and billing lag prevent guaranteeing a hard bill ceiling; use short TTL, restrictive IAM, monitoring and quota alerts. Do not reuse production soft-delete setting in test bucket. No data deletion or billing activation in this candidate.

## Completed source-level components
- GCS JSON resumable transfer/range and keyless IAM V4 signed read URL primitives.
- Strict media inventory, durable per-file migration step, restartable SHA-256 verification checkpoint, CAS cutover change builder.
- Browser allowlist for signed GCS URL responses.
- Dry-run-first test bucket provisioning script and offline tests.

## Integration gates (not complete merely because primitive tests pass)
1. Wire the owner-only step runner to the current Firestore and Drive adapters and actual GAS execution time/quota. Persist per-file state and quota reservations in private docs; no session URI in logs. Freeze HTTP writes and scheduled backup only for atomic cutover, validate no staging/backup/restore conflict.
2. Wire GCS port into all read/stage/write routes and the direct native media UI, remove old GIS consent/recovery actions; renew signed URLs on user action without browser OAuth. Use native range playback and test iOS MOV/HEIC/PDF; not all codecs guaranteed.
3. New upload must use provider verified checksum with the existing SHA-256 contract; never trust client metadata alone. Complete staging/abort/orphan cleanup and quota reservations.
4. Backup GCS originals to independent Drive with resumable copy and verification; restore from Drive to GCS with same stable attachment ID; preserve existing Drive-based backups. Reuse existing previews or generate from native media without full video download.
5. Run full regressions and actual bounded region comparison, then prepare a single final GAS deployment and cutover. Do not switch production before all gates pass.

References: https://cloud.google.com/storage/pricing ; https://docs.cloud.google.com/storage/docs/access-control/signed-urls ; https://docs.cloud.google.com/storage/docs/performing-resumable-uploads .

## Budget-first setup
The test provisioning script now creates a 500 JPY project budget with 100/200/300/500 JPY notification thresholds before creating buckets. Existing named budget is not duplicated; inspect its settings. Unlinked billing or currency mismatch stops the setup; no automatic billing linking or card registration. Dry run by default. Actual execution needs owner's authenticated Cloud Shell. No original files are transferred. Official command reference: https://docs.cloud.google.com/sdk/gcloud/reference/billing/budgets/create .

## Signed read trial
The isolated candidate can serve already verified Cloud Storage copies through the existing authenticated single-media link endpoint, while Firestore still points to Drive. Explicit P03L_GCS_READ_TRIAL=YES is required. The candidate web UI uses the native media source directly, does not install the separate Drive consent SDK, retains no-referrer, and suppresses an extra video download for thumbnail generation. This does not activate production or implement new GCS writes or backup/restore yet.

## Storage adapter and backup candidate
Added the verified-generation receipt adapter, a bounded direct-upload controller that verifies SHA-256 before staging adoption, and resumable GCS-to-Drive backup copying. These are isolated modules; they must not be described as deployed or as full backup/restore integration. The original three-field raw reference is retained. Tests exercise cross-user isolation, corruption rejection, resumability, and no double upload. Full cutover remains disabled until the live composition, accounting, and restore path are tested.

## Integrated candidate routing (still disabled)
Existing live read/staging/large upload routes, logical backup capture and isolated recovery destination have GCS adapter hooks in the generated candidate bundle. The existing Google login scope remains unchanged. Legacy Drive references remain readable. Storage reservations count abandoned sessions conservatively, do not reset monthly, and include the migrated baseline. The candidate new-file limit is 1 GiB for direct/chunk uploads. Backup and restore copy continuations use BUSY, never publish incomplete receipts. The owner cutover remains dry-run-only: no storage-mode flag has been set and no production reference changed. Real IAM/CORS, transfer timing, iPhone, restore and rollback still require actual environment tests.

## Final switch candidate
Added an explicitly gated owner-only atomic switch for the existing Firestore media references, with a receipt in the same transaction. The HTTP service must be frozen, there must be no active backup/recovery or recently uncommitted uploads, the GCS object generation and checksum metadata must match the verified receipts, and actual environment acceptance and separate cutover approval properties must be present. A lost commit response can recover using the receipt, and HTTP remains stopped. Original Drive files are retained. The code is not executed or enabled; the actual Cloud Storage bucket and device tests are still missing.

## Retire separate Google Drive consent
Removed the browser-side token reader, its consent dialog, account-reset action and obsolete tests from this candidate. Earlier versions remain in Git history. Retain the intentional server-side fallback for pre-migration Drive originals. GCS URL-only browser checks replace the retired full-download check. No new Drive OAuth scope is requested from either user.

## One-start continuation
Migration runs in bounded batches (90-second soft deadline, at most 24 steps), with an owner-only temporary one-shot trigger. It reserves up to the six-minute Apps Script execution limit before each invocation and settles the reservation after normal completion, using a rolling 24-hour 30-minute migration budget. It pauses on terminal errors, stops on completion and leaves existing backup/reminder triggers unchanged. Resume uses the same verified proofs; a changed attachment inventory refreshes the plan, and unrelated edits do not force repeat transfer. Removed objects' reservations are retained conservatively. No real trigger is installed by CI.
