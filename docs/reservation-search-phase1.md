# ALL reservation search: phase 1

Read-only monthly availability. Default doctor D=1 and menu A=24 based on the
owner's existing Shortcut, not confirmed independently for the second clinic.
Use a private server-side authenticated adapter; never store chart numbers or
PINs in public code, URLs returned to the frontend, or logs. No background polls,
booking submission, modifications, cancellation or calendar write in phase 1.

The pure module accepts explicit year/month, weekday selection, individual
allowed and excluded days (exclusions win). It requests only intersecting
weeks, one login, and reports failed weeks separately from zero availability.
The parser derives from the owner's text conversion approach and fails closed
when date headers or rows don't match. Fixtures are synthetic, modeled on the
provided example, not real availability.

Next: verify actual HTML, response character encoding, session/cookie handling,
and both clinics' menu/doctor selection with an authorized read-only request;
integrate with existing authenticated backend and private credentials store;
add client UI and test actual availability before deployment.

## Reservation completion without Shortcuts

After all hospital-side bookings have been explicitly confirmed, the completion
screen offers a local appointment registration button. It uses the existing
record-create API, resolves clinic/cat master IDs, keeps individual time slots,
and reuses stable per-flow/per-pet operation IDs. Existing matching appointments
are skipped; partial failures can be retried. No master entries are fabricated.
The screen exposes shared post-booking controls once registration is confirmed.
Manual appointments use the same ICS generator and optional message preview.
The ICS contains one event at the earliest selected time, with the original
owner calendar title, and no duration. Registration on iPhone is user-initiated.
LINE direct-send configuration is deferred; optional manual sharing is available
but neither LINE nor iPhone registration blocks finishing the local workflow.
No Shortcuts bridge is required. Do not expose chart numbers, telephone suffixes
or API credentials in client code. Tests use synthetic data only.
