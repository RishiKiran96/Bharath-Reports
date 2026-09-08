# Authentication direction (2026-08-21)

**Binding future product direction.** This records a founder decision while the
existing phone/SMS authentication work is in progress. It does not authorize
deployment, provider activation, or migration of real user data.

## V1 authentication

- Email passwordless sign-in: magic link or emailed one-time code.
- Sign in with Google.
- Sign in with Apple is optional and follows email and Google.
- `auth.users.id` is the canonical account identity. Use provider identity for
  account linking; Apple may provide a private relay address.

## Exclusions

- No phone number collection, storage, phone OTP, or phone-based recovery.
- No MSG91, DLT, SMS sender header, custom SMS hook, or SMS marketing workflow.
- No Aadhaar, UIDAI, DigiLocker sign-in, or DigiLocker document retrieval.

## Required engineering follow-through

1. Replace phone-claim invite acceptance with verified-email or secure
   one-time invite-token acceptance.
2. Remove phone assumptions from onboarding, consent, invites, deletion,
   tests, and documentation.
3. Retire SMS code and MSG91/DLT secrets only after the email/OAuth path passes
   tests; make forward migrations for any shared environment.
4. Retain Turnstile and rate limiting for email/OAuth abuse prevention.
5. Select a production transactional-email provider before public access.

## Deferred founder-side setup

- Google Cloud OAuth consent screen and web client.
- Apple Developer membership before enabling Apple sign-in.
- Transactional email provider when public-volume delivery is required.
