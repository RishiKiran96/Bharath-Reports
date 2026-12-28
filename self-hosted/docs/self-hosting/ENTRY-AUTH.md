# Entry, Google authentication and product feedback

## Google configuration

Configure a Google OAuth **Web application** client with the exact redirect URL
`https://bharathreports.com/api/v1/auth/google/callback`. The API environment
requires `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and
`APP_ORIGIN=https://bharathreports.com`. No browser client secret is needed.
The Google button becomes enabled only when both API credentials are present.
The authorization-code flow uses PKCE and browser-bound state. The API exchanges
the authorization code with Google and reads the verified identity from Google's
userinfo endpoint; it saves an HMAC of the stable subject. Existing phone accounts
are not automatically linked to Google accounts. Google login initially creates
an account without a phone number and requires the existing profile/consent flow.

Apply migration `006_google_onboarding_feedback.sql` via the existing migration
runner and grant the runtime role INSERT on `br.product_feedback` and SELECT/INSERT/UPDATE/DELETE on `br.email_challenges`; existing
`br.users` permissions cover the new columns. Apply migrations before deploying
new API and web builds. Keep the OAuth callback request URL out of proxy logs.

Passwordless email codes use Brevo transactional email. Configure
`BREVO_API_KEY` and an approved `AUTH_EMAIL_FROM` (e.g. `login@bharathreports.com`).
Configure the sending domain in Brevo and verify delivery to a test mailbox before
activation. The API stores only HMACs of verified email addresses and expiring
one-time codes. It limits sending by address, IP, and a 250-send daily window.
The form is visibly pending until both credentials are configured. The invite-based
phone flow remains available for pilot users. Email and Google identities are
independent until a user-authorized account-linking flow is added, so switching
methods can create a separate account.

Feedback uses an allowlisted page/category and up to 1,000 characters of product
feedback. Submissions are stored in PostgreSQL for operator review and carry no
account ID. The dialog asks users not to include personal or medical details.
The first-use tour records completion or skipping per account on the API.

## Next OCR phase (planning)

- Compare on-device and server-local open-source OCR against a synthetic report
  and device-photo benchmark. Start with Tesseract/PaddleOCR and image crops,
  then use a small vision model only for cases that fail confidence and format
  checks. Track extraction quality, latency, compute and per-report cost before
  selecting a paid fallback. No external clinical data processing until approved.
- Offer camera capture and file selection. Preserve original capture date/time
  from camera capture or EXIF when available; show the source, allow changes, and
  default missing metadata to the time of entry. EXIF is not a trusted measurement
  time by itself, and camera clocks can be inaccurate.
- Classify images as lab report, glucometer, blood-pressure monitor or uncertain.
  Keep extraction suggestions editable; unknown or low-confidence images use
  manual entry. For glucose confirm value/unit, measurement date/time and context
  (fasting, before meal, after meal, random, or unknown). For blood pressure confirm
  systolic/diastolic and optional pulse, date/time, and optional position/context.
  For lab reports confirm patient profile, printed date, test names, values, units,
  reference ranges and panel title.
- Reuse existing report drafts and care-center data models, and store only
  confirmed text values. Never automatically save based on classification or OCR.
  Keep source images transient and release bytes on cancel/save.
- Benchmark with synthetic or approved samples including glare, rotated photos,
  decimal points, unit variation, poor contrast and multiple readings. Test
  correction, duplicate prevention, mobile camera permissions and cancellation.
