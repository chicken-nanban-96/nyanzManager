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

## Reservation completion: iPhone Shortcuts bridge

The original owner shortcut prompts for date, cats, hospital and remarks, then adds
an event with the same start and end time, and optionally sends LINE to its existing
fixed group. The app now generates the same title and a clinic-specific message
with remarks; separate appointment times are listed if they differ. Other clinics
use the public booking URL from the hospital master if present.

Do not put real chart numbers, phone suffixes, or group identifiers in this public
repository, in the web application, or in a launch URL. Keep them exclusively in
Shortcuts on the owner's device. To reuse the existing actions, duplicate the
owner shortcut as 「にゃんまね予約後処理」. Replace its date/cat/hospital/remarks prompts
with Get Dictionary from Shortcut Input. Use dictionary keys `start` (convert to
Date), `title`, `message`, `remarks`, `hospital`, `hospitalKey`, `reservationUrl`.
For the calendar action use start for both start and end, and title for event name;
retain the original calendar/settings. Retain the Send / Don't send menu. In the
Send branch use message as the text, append the original two login-information
lines only if hospitalKey is gyotoku or shinkamagaya, then reuse the original LINE
send action and destination. For other clinics send the message as-is. Do not use
the existing unconditional two-clinic URL branch. The app opens this shortcut with
JSON input; the original shortcut remains unchanged. No actual message or calendar
write is tested by CI. On-device confirmation is necessary. The generic share
and ICS fallback deliberately omit login secrets.
