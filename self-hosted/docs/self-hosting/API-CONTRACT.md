# Synthetic vertical-slice API contract — current delta v1.2 (2026-09-07)

## v1.2 current behavior (supersedes conflicting historical text below)

- `GET /subscription`, session required, no-store: `{plan:'free'|'plus',status:'free'|'active'|'canceling'|'expired',billingEnabled:false,monthlyPriceInr:number|null,periodEnd:string|null,limits:{familyMembers:number,ocrPerMonth:number},usage:{ocrThisMonth:number}}`.
- Default Free: 3 linked members, 10 extraction attempts per UTC month. Plus: 10 members, 60 attempts. Price is `SUBSCRIPTION_MONTHLY_PRICE_INR` (unset by default). No checkout/webhook/public upgrade endpoint; paid entitlements can only be provisioned by a trusted operator/migration role. API runtime gets SELECT-only on subscriptions.
- All family caps use current server entitlements; owner row locks serialize link creation. Expiry/downgrade limits new links and extraction, preserves existing links, reports and export. Links grant no medical-record access.
- Care entries use existing report CRUD. Glucose series are separate by context and unit; HbA1c comparison accepts `%` only, paired blood pressure accepts `mmHg` only. No inferred ranges or medical targets.
- OCR monthly reservations are atomic and count processing attempts (including rejected/failed work and retries). An unconfigured provider or occupied concurrency slot does not consume the monthly allowance. Existing hour/day abuse limits also apply. 429 `ocr_monthly_limit` / `ocr_busy` include Retry-After.
- At most two extraction calls in one API process, including images. PDFs: max 25 MiB, 50 pages, 24000 extracted characters. A bounded worker thread enforces a 30-second parser timeout and heap limits; page rendering is capped during parsing. Image-only PDF: 422 `pdf_no_text`; oversize content: 422 `pdf_too_long`. No silent prefix truncation. Parser errors/timeouts: generic 400. PDF parser `pdf-parse@1.1.4` remains a legacy dependency; migration to a maintained parser is a pre-pilot review item.
- Files stay transient in application memory, and both `X-Ocr-Image-Storage:none` and `X-Ocr-File-Storage:none` are sent. Nginx templates stream requests without request/response temp-file buffering; OCR has a 36 MiB JSON body limit. These templates require actual nginx validation before deployment.
- Known inexpensive model allowlist: `glm-5.3-flash` and `deepseek-v4-flash`; the latter is text-only, so image extraction is unavailable with that configuration. No expensive fallback. Upstream retention/commercial-use approval remains unverified. OpenCode Go is documented as a coding-agent service: https://dev.opencode.ai/docs/go/ ; do not treat the development worker subscription as production OCR approval.
- Migrations 003 (subscriptions/usage) and 004 (forward member-code generator hardening) are new. Migration 002 was restored byte-for-byte to preserve existing migration checksums. Apply reviewed grants explicitly; never erase an applied migration journal to bypass checksum checks.

## Control Centre delta (2026-12-27)

All `/api/v1/admin/*` routes require a valid admin session (`__Host-br_admin` HttpOnly cookie in production; separate from family sessions); unauthenticated requests return 401. Admin accounts are provisioned only on the host via `dist/src/admin-cli.js` (password + TOTP MFA); no self-signup/reset. Unsafe methods require exact Origin + JSON (global CSRF). Response is always no-store.

- `GET /admin/session` → `{admin:{username}}` or 401
- `POST /admin/auth/login` `{username,password}` → 202 `{mfaRequired:true,expiresInSeconds}` + pending MFA cookie; 401/429
- `POST /admin/auth/mfa` `{code:"123456"}` → `{admin:{username}}` + admin session cookie; 401/429 (5 attempts per challenge; TOTP replay rejected)
- `POST /admin/auth/logout` `{}` → 204 (revokes session)
- `GET /admin/overview?range=today|7d|30d|90d`, `/admin/usage`, `/admin/infrastructure`, `/admin/security` → sanitized dashboard data (no PHI; feedback text only in feedback routes)
- `GET /admin/feedback?status=&priority=&category=&q=&sort=newest|oldest&limit=1..100&offset=` → `{items,total,unreadCount}` (bounded; joined user is pseudonymous id/auth method/signup date/plan only)
- `PATCH /admin/feedback/:id` `{status?,priority?,notes?,read?}` → `{item}`; updates existing `br.product_feedback`; audit-logged (no note text in audit metadata)
- `POST /admin/feedback/:id/github` `{confirm:true}` → `{item,issueUrl}`; 503 `github_unavailable` if `GITHUB_TOKEN`/`GITHUB_REPO` unset; no call without explicit confirmation; existing issue URL returned idempotently
- `GET /admin/feedback/export.csv` → CSV attachment (formula-injection escaped; audit-logged)
- Admin auth/feedback failures/rate limits/CSRF rejections are recorded in `br.security_events` (hashed IP only); admin actions in `br.admin_audit_log`. Feedback submitted while signed in is linked via `product_feedback.user_id`; existing/anonymous feedback remains anonymous.

Operational telemetry is server-side only: `br.app_events` stores allowlisted event names/reason codes; Umami receives sanitized pageviews/custom events via `proxy.ts`/`telemetry.ts`. No report contents, names, phone/email, query strings, feedback text, tokens or raw IPs are sent/logged.

## Historical v1 / v1.1 contract

All endpoints `/api/v1`. Same-origin browser fetch, `credentials: 'same-origin'`, `cache: 'no-store'`. All responses no-store. JSON mutations require exact configured Origin. No browser auth token handling. Dates ISO `YYYY-MM-DD`; identifiers UUID; result values text (no medical interpretation). Error envelope `{error:{code:string,message:string}}`, generic safe message. Invalid inputs 400, no session 401, denied/not-owned 404 (no existence leak), conflict 409, abuse 429, media-type mismatch 415, unavailable 503. Validation strips/rejects unknown fields rather than mass assignment.

| Method/path | Request | Success |
|---|---|---|
| GET /health | none | 200 `{status:'ok'}` liveness only, no build/env/secrets |
| GET /ready | none | 200 `{status:'ok'}` if DB migration ready, otherwise generic 503 |
| POST /auth/otp/request | `{phone:'+91…',inviteToken:string}` | 202 `{accepted:true,challengeId:UUID}` (same shape even if denied; no existence oracle) |
| POST /auth/otp/verify | `{challengeId:UUID,code:string}` | 200 `{user:{id:UUID},csrfProtected:true}` + session cookie; generic failure |
| GET /session | none | 200 `{user:{id:UUID}}` or 401 |
| POST /auth/logout | `{}` | 204 + revoked session, cleared cookie |
| GET /people | none | 200 `{people:Person[]}` |
| POST /people | `{displayName:string,dateOfBirth?:string,relationship:'self',consent:{accepted:true,version:'pilot-v1'}}` | 201 `{person:Person}`; one self per account |
| GET /people/:personId/reports | none | 200 `{reports:Report[]}` bounded to 100 latest, date/id descending |
| POST /people/:personId/reports | `{title:string,reportDate:string,labName?:string,notes?:string,results:ResultInput[]}` | 201 `{report:Report}` transactionally saved |
| POST /ocr/extract | `{imageBase64:string,mimeType:'image/png'\|'image/jpeg'\|'image/webp'}` | 200 `{report:OcrReport\|null,rejected:boolean}`; session required |
| DELETE /people/:personId/reports/:reportId | `{}` | 204; both IDs and owner checked, audited |
| GET /export | none | 200 `{schemaVersion:1,exportedAt:string,people:Person[],reports:Report[]}` JSON attachment, authenticated, bounded pilot size |

`Person={id,displayName,dateOfBirth:string|null,relationship:'self',createdAt}`.
`ResultInput={testName:string,value:string,unit?:string,referenceRange?:string}`.
`Report={id,personId,title,reportDate,labName:string|null,notes:string|null,results:ResultInput[],createdAt}`.
`OcrReport={title,reportDate:YYYY-MM-DD|null,labName:string|null,results:[{testName:string,value:string,unit:string|null,referenceRange:string|null}]}` (unit/referenceRange nullable).
Recommended caps: body 32KiB, title/name/test 120 chars, unit 40, value/range 120, notes 2000, results 1..30. People/list reports capped; explicit export cap failure, not silent data truncation.

## Contract v1.1 delta — 2026-09-06 founder wave (Astra)
All v1 rules (origin CSRF, no-store, 404-not-owned, audit ids-only, generic errors) apply to every new endpoint.

| Method/path | Request | Success |
|---|---|---|
| PUT /people/:personId/reports/:reportId | same shape as create (full replace: title?, reportDate?, labName?, notes?, results 1..30) | 200 `{report:Report}` transactional replace, audited `report_update`; not-owned/missing 404 |
| GET /session (extended) | none | 200 `{user:{id},memberCode:string}` — memberCode is the user's permanent share code |
| GET /family | none | 200 `{members:[{userId,displayName,linkedAt}],limit:3}` |
| POST /family/links/by-code | `{code:string}` | 201 `{member:{userId,displayName,linkedAt}}`; unknown 404, self/dupe 409, over limit 429 `family_limit` |
| POST /family/links/phone | `{phone:'+91…'}` | 202 `{accepted:true,challengeId:UUID}` generic (same OTP limits/budgets; challenge bound to link intent) |
| POST /family/links/verify | `{challengeId:UUID,code:string,displayName:string}` | 201 creates-or-uses account for that phone + links; generic failure; limit enforced |
| DELETE /family/links/:memberUserId | `{}` | 204 unlink only (member account/data untouched), audited |

- memberCode: 8-char Crockford base32, CSPRNG, unique, immutable; shown to owner for sharing. Family viewing of member health data is NOT in this slice (deferred; consent design pending) — linking alone exposes nothing.
- Migration 002 owned by br_migrate: `br.users.member_code` unique + `br.family_links(owner,member,created_at, PK(owner,member))`. Runtime role DML-only.
- OCR PDF extension: `POST /ocr/extract` also accepts `mimeType:'application/pdf'` (magic `%PDF-`, ≥10KiB ≤25MiB, ≤50 pages, ≤24000 extracted characters, memory-only, same header). Extract text server-side with one pinned reviewed dependency (no exec, no disk), apply a medical-content heuristic; non-medical → 200 `{report:null,rejected:true}`. Structuring reuses the configured OpenCode Go model; upstream failure 502 `ocr_upstream`. Per-user/IP/day buckets shared with photo OCR.
- Client UX requirements (not new endpoints): panel-derived titles (≥2 tests from one catalog panel → panel name e.g. "Complete Blood Count"), value-vs-range sanity warnings are advisory only and never block save, OCR per-photo retry reuses the SAME file, per-result remove in OCR drafts and report edit.

## OCR photo extraction (memory-only)

`POST /ocr/extract` takes exactly ONE lab-report page photo as base64 JSON and returns structured
fields via the GLM 5.3 Flash multimodal model (OpenCode Go gateway). Photos are NEVER stored: the
image is decoded, magic-byte sniffed and size-bounded (>=10 KiB, <=4 MiB decoded) entirely in
memory, then discarded when the reply is sent — no disk writes, no DB rows for the image or
extracted values, and every response carries `X-Ocr-Image-Storage: none`. The client later saves
returned fields through the existing report endpoints.

Limits and behavior: route bodyLimit 36 MiB override; invalid base64/size 400; declared
`mimeType` not matching actual magic bytes 415 `bad_media_type`. Durable rate buckets (429 with
`Retry-After` seconds): per-user 30/hour, per-IP 60/hour, per-user 150/day. Config:
`OPENCODE_GO_BASE_URL`, `OPENCODE_GO_API_KEY` (unset key -> 503 `ocr_unavailable`),
`OPENCODE_GO_MODEL` (`glm-5.3-flash`). Upstream failure/timeout/unusable model output -> 502
`ocr_upstream`; only the error code is logged, never the key, image or model content. Non-medical
photos (selfies, memes, app screenshots, notes, scenery) -> 200 `{report:null,rejected:true}` for
a friendly client message; medical pages -> 200 `{report:OcrReport,rejected:false}` with max 30
results and lengths capped as in report create (title 120, testName/labName 120, value 120, unit
40, referenceRange 120) — long values are truncated, never failed. Returned fields are editable
drafts for review before saving. Audit action `ocr_extract` records ids only (`ref_type 'ocr'`,
`ref_id null`, no payload).

## Synthetic auth mode
Default auth transport is disabled. Development/test gateway only when NODE_ENV != production AND APP_MODE=synthetic AND explicit OTP_DRIVER=synthetic. Do not return/log a generated OTP or add any public debug endpoint. Automated API tests inject a capture gateway. Local interactive testing may use a server-configured synthetic fixed code ONLY for a documented reserved synthetic phone (+919000000001) and operator-created invite; test mode cannot accept arbitrary real numbers. Such credentials supplied through local env mechanism, never command line or tracked files. Configuration must fail startup if a synthetic driver is used in production. Staging with NODE_ENV=production remains OTP-disabled until an approved real gateway or separate reviewed synthetic staging strategy exists. UI explains this honestly; it must not fake success.

## Deferred, not pretend-complete
Family/dependent access/consent, summary CRUD, report update, full search, account deletion/reauthentication, delivery provider implementation and recovery are later slices. No real pilot until these and PLAN.md security/operations gates pass. Backend worker may flag needed contract adjustments; cannot silently change shapes. Frontend depends only on this file, never archived Supabase clients.
