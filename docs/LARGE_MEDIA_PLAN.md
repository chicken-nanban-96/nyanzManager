# Large attachment support (candidate, not deployed)

Goal: remove application-defined attachment byte ceilings for all already supported media types, subject to Drive storage, provider and device limits. Do not simply raise the legacy profile. Current limits also exist in temporary staging, HTTP transport, journal validation, archive metadata, backup copying, ZIP export and browser memory. Existing production files and API behavior remain unchanged until the full path is verified.

Implemented here: isolated Drive resumable transfer primitive and mock tests. It accepts arbitrary safe-integer file lengths, supports provider-confirmed offsets, recovers uncertain outcomes, verifies final ID/root/size/SHA256 and supports bounded range downloads. It does not itself authenticate users or check sharing permissions. No live route invokes this module.

Remaining integration gates:
- authenticated owner-side session state in private Firestore, stable pre-generated Drive ID, quotas/cleanup and per-actor access; do not expose tokens or session URI to browser or logs;
- browser file slicing, incremental SHA256, progress and retry; small files keep fast existing path; validated MIME sniffing; no entire large file base64 in memory;
- GAS transport adapter, chunk actions with bounded payloads, resumable finalization into existing staged-media contract, provider metadata and ownership/permissions validation;
- journal / staging capacity and cache behavior; remove arbitrary committed-byte ceiling only when backup and restore support same range;
- Drive server-side backup and restore copies with checksum, private-root checks, durable progress, no full binary reads; streamed or split export rather than allocating a huge ZIP;
- test interrupted uploads, quota errors, wrong checksum, wrong root, missing original, non-video attachments, history retention and existing originals; iPhone and GAS actual large-file smoke test before deployment.

Google documentation: https://developers.google.com/workspace/drive/api/guides/manage-uploads and https://developers.google.com/apps-script/guides/services/quotas

Additional candidate primitives: incremental SHA-256 over bounded browser slices, and provider-side original copy with reserved destination ID plus digest/metadata verification. Copy API behavior and sharing still require real Drive smoke tests. These are not connected to current application routes.

Implemented the durable actor-scoped upload workflow and bounded browser sender; tests cover an actual 25 MiB+ byte stream with simulated provider, response-loss resume, idempotent finalization and other supported file types. Caller must still connect authenticated gateway, private Drive adapter and verified staging adopter. No production route advertises the feature yet.

Authenticated gateway integration hooks now allow a configured large-media controller to receive actor-bound requests; existing API remains unchanged when unset. Staging supports adoption of provider-verified raw originals without binary reads, and full journal fallback can publish them using the verified raw reference. Default legacy limits are unchanged. Native adapter, client feature advertisement, and large archive/restore/display remain gates.

GAS adapter now connects the actor-bound workflow, 2 MiB range retrieval, provider SHA verification, provider copy for backup and isolated recovery, and feature-gated capacity profile. Production remains unchanged until an actual owner-run smoke test and the remaining browser retrieval/UI tests pass. Transfer cleanup and full-size ZIP export still require work.

Owner-only verifyAndEnableNyanzLargeMedia performs an actual 25 MiB+ provider upload, confirms resume offsets, range reads, verified independent backup and restore copies in generated isolated roots, removes only those generated roots, and enables the feature only on success. Publish compatible browser release before running this owner function. No existing data migration or OAuth changes.
