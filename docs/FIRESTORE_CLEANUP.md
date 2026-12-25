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
