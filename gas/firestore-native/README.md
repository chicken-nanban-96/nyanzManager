# Firestore native quick rehearsal (synthetic only)

This package is **not the live Web App** and has no doGet/doPost. Never paste it into the live GAS project. Use the existing isolated Firestore rehearsal project only. Code.gs is the entire replacement, including OwnerQuick.gs; do not add OwnerQuick.gs separately. The appsscript.json file supplies the required scopes. The previous quick run's data and root are preserved. The V3 checkpoint and Drive root are independent of V1/V2; previous results remain saved.

- `startNyanzNativeQuick`: start or resume; existing complete V3 result is returned without rewriting data.
- `statusNyanzNativeQuick`: check the saved measurements; does not rerun the trial.
- `stopNyanzNativeQuick`: stop only this test trigger.

The test uses 1,000 synthetic visits, verifies the initial view and selected record, then saves a visit and creates/updates a note. Initialization uses resumable batches of at most 80 data documents and one checkpoint, with a per-execution write budget. Seed measurements aggregate completed initialization steps; elapsed time between triggers is excluded. It records actual Firestore API times, document counts and status. On a clean run it does not reread the just-returned record or check operation receipts before every save. A durable in-flight checkpoint ensures an interrupted write is reconciled before a retry. No production data, live deployment, or unrelated trigger is changed.

## Attachment trial (completed V3 only)
After completing the 1000-record trial, run `startNyanzNativeMedia`, inspect `statusNyanzNativeMedia`. Separate checkpoint; reuses only its isolated synthetic root/namespace. Valid single-page padded PDFs of 1 and 5 MiB; upload, new note, replacement, second member native read and SHA checks, history original retention, thumbnail availability, visit attachment. File preparation and between-trigger waits excluded; no iPhone HTTP/network/rendering. Missing Drive thumbnails are explicitly reported, not counted as rendered. Existing V3 results are not overwritten; no production data or unrelated triggers touched.

## Attachment V2: everyday workflow only
Same isolated completed V3 namespace, new checkpoint and operation/upload IDs. Old V1 measurement remains intact. Tests note body change retaining its original, adding a separate new PDF, replacement, removal, history read, and attaching a distinct newly uploaded 1 MiB PDF to a different synthetic visit. No cross-record attachment reuse speed work. The bounded save reuses staging's verified bytes and digest rather than reading the same original again; non-staged/legacy paths retain their checks. Signed-byte conversion uses a typed view rather than per-byte mapping. Real speed is unverified until rerun.

## Focused attachment profiler
After V2 media trial, run `startNyanzNativeMediaProfile` then `statusNyanzNativeMediaProfile`. Six operations (1 MiB upload/save/read, 5 MiB upload/replace/read) with separate durable checkpoint, distinct fixture IDs, same synthetic namespace. Reports elapsed ms and per-category [calls, ms] for Drive binary/text/metadata/rename, hash, byte size, base64 and outer JSON encode/decode, plus Firestore HTTP and residual. Drive methods include internal conversion/metadata; residual includes server logic, inner JSON and runtime overhead. No timing of client preparation, post-read client SHA check, or browser/network. No production files or other handlers touched. No performance change is claimed by instrumentation alone.
