# にゃんまね Web Push 候補版

- Existing authenticated API; one explicitly registered device per household account.
- Firebase Cloud Messaging HTTP v1 with the existing cloud-platform OAuth scope. Do not issue service-account keys.
- Reuse the 15-minute server scheduler. New notifications after device enrollment are checked in bounded sequence batches. No bulk historical notifications.
- Daily toilet reminder (default time 21:00 JST, disabled until selected).
- Daily monthly net usage cost (default time 09:00 JST, disabled until selected): only the administrator, requires standard Cloud Billing export to BigQuery. This is the reported usage cost, not the final invoice. Query maximumBytesBilled = 50,000,000. Missing data is not zero.
- Firestore Standard free quota indicator: reads, writes, deletes, storage. Default database only, Pacific-time day for operations, hourly sample, 80/90/100%. These monitoring counts are not a complete billing meter and may lag. The Tokyo Cloud Storage bucket does not qualify for the US-region always-free storage allocation. Firestore outbound traffic and account-wide billing are not yet monitored here.
- Do not enable other paid products or change billing plans. For the billing feature, explicitly enable standard billing export in Cloud Billing and provide the existing table ID/location in the private Cloud Shell config file; BigQuery can incur small charges, subject to the query cap.
- Setup: run scripts/prepare-push-firebase-owner.sh, copy only the public Web Push VAPID key from Firebase console, then run scripts/install-push-owner.sh with the reviewed immutable commit. Both use existing owner sessions. No secrets are requested in chat or committed. UI and service worker must be deployed to the current PWA scope with CSP allowing the pinned SDK and registration APIs.
- Real-device acceptance: enable one notification kind, register on iPhone Home Screen, send test, confirm receipt with the app closed; verify no duplicates, explicit logout/revocation, both members separately. Keep existing notification inbox as the fallback.
