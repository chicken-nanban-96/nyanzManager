# Owner acceptance after direct migration (2026-12-29)
Observed from owner terminal: DIRECT_MIGRATION_OK: 69 verified; no cutover. Total bytes 1,139,492,545. Tokyo selected after iPhone comparison. Old Drive originals kept. Do not restart the GAS worker; its displayed paused cursor may be stale. Firestore project remains unbilled, Storage uses dedicated project.

## Real-provider acceptance, before the public deployment changes
Install the separate owner-only GcsOwnerAcceptance.gs file beside the existing candidate (clasp push, no deployment). Run verifyNyanzGcsProviderAcceptance once from the owner editor. It checks the existing cutover plan, signed range reads for each present MIME, actual synthetic PNG upload through the controller/provider, actor access checks, independent Drive backup and GCS restore. It uses a private temporary folder and generation-matched cleanup of exactly two synthetic objects. The real app's records, URLs, flags and existing backups are not changed. Budget reservations are kept conservatively. It does not verify browser direct upload, iPhone codecs or full application backup/restore; it does not set real-tests-verified. On failure inspect the returned code; do not cut over.

## Remaining gates
1. Confirm provider acceptance and paused migration. If inventory changed, refresh plan in GAS then use direct copy only for changed files.
2. Prepare matching public frontend with existing OAuth callback/endpoint; keep old release available for cached clients, no separate browser Drive OAuth. Deploy candidate GAS version to existing deployment ID only when ready; set read trial before switching the frontend. Verify actual media opening and video seeking on iPhone, member access, no additional consent.
3. Actual browser upload and integrated backup/restore test must pass before final approval. Use isolated test artifacts, not clinical records.
4. Freeze HTTP, check pending backup/staging, confirm cutover, CAS change of references and receipt, resume HTTP. Never blindly roll back old server after refs changed. Drive originals and historical backups intentionally retained. Retire only inactive test/legacy paths after successful operation.
