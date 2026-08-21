# Bharath Reports — Project Handover

> **Codename:** Project Blue Arrow
> **Public brand:** Bharath Reports
> **Status:** Pre-launch. Brand/domain/runtime decisions are settled; the static landing page and a local Supabase schema/RLS foundation exist, while authentication and product flows are not yet implemented. The binding next product move is `UP0` in the upstream reuse plan.
> **Owner/founder:** Rishi Kiran (resident doctor), Vijayawada, Andhra Pradesh, India
> **This document synthesises 9 ChatGPT/Codex working sessions.** Full raw transcripts are in `output/chatgpt-shares/`.
>
> **Hosting update (2026-08-20):** [`docs/architecture/ADR-002-vercel-supabase.md`](docs/architecture/ADR-002-vercel-supabase.md) supersedes older Cloudflare Pages/Workers and VPS-app plans. Canonical now: Wix DNS, Vercel public/static + client-rendered Next.js shell at `app.bharathreports.com`, direct browser-to-Supabase Pro Mumbai for health data, VPS static apex only. Vercel must not process medical payloads under the current DPA boundary.

---

## 1. One-paragraph summary

Bharath Reports is a mobile-first, personal + family health-record platform for India.
The product promise is **"text records free; report images never required"** — users type in lab values,
prescriptions and notes, and manage profiles for themselves, children and elderly parents under one
account. The internal codename is **Blue Arrow**. The `.com` domain is owned and verified. A
plum–mauve brand system, a one-page landing prototype, and a locally tested Supabase schema/RLS foundation are done. The current plan is an invitation-only
30–50-person pilot in Vijayawada built on Vercel Next.js (Mumbai `bom1`) + Supabase Pro (Mumbai), with
OTP login via MSG91/DLT. Production infrastructure starts with synthetic data only.

---

## 2. Identity & brand

| Element | Value |
|---|---|
| Public brand | **Bharath Reports** |
| Internal codename | **Blue Arrow** |
| Domain (owned, verified) | `bharathreports.com` |
| Defensive/alternative domains | `bharathreports.in`, `bharatreports.in`, hyphenated `.com` (redirect only) |
| SMS sender header (6-char) | `BHARPT` (also discussed `BHRPTS`, `BRPRT`) |
| Tagline (working) | "Your family's health reports, sorted forever." |
| Strongest product hook | **"Every test. Every family member. One private timeline."** |
| Short description | A private place to organise and preserve your family's health records. |

**Naming rationale:** "Bharath Reports" is memorable and matches the future "Bharath" brand family.
Caution: in healthcare it can be confused with Ayushman Bharat / government services, so the website and
SMS footer must state it is a **private** service, not affiliated with the Government of India.

### Finalised visual identity (logo + palette)

Logo direction finalised: **geometric-human symbol** — a lowercase "b" / person beside their records
(more ownable than the earlier shield/document concept). Wordmark: **Bharath Reports** on one line,
"Bharath" slightly heavier.

Final palette (already applied in `app/globals.css`):

| Role | Colour | Hex |
|---|---|---|
| Primary ink | Deep plum | `#1F0A0D` |
| Secondary | Dusty mauve | `#8E767C` |
| Muted text | Plum-grey | `#5D494E` |
| Borders | Soft mauve-grey | `#C4B9BC` |
| Secondary surface | Pale mauve | `#F1ECEE` |
| Main background | Warm white | `#FAF8FA` |

Current CSS variables in the prototype: `--ink: #1f0a0d; --plum: #5d494e; --mauve: #8e767c; --line: #d9cfd2`.
Interface style: large rounded cards, spacious layout, soft borders, minimal shadows, simple geometric icons.
Avoid bright blues / neon medical greens.

Logo assets in `public/`: `bharath-reports-logo.png` (full), `bharath-reports-mark.png` (cropped mark).
Still needed: SVG versions + horizontal, icon-only and monochrome variants.

---

## 3. Founder / legal entity

- **Founder:** Rishi Kiran — resident doctor, Vijayawada, Andhra Pradesh.
- **Proposed parent company:** Sri Balaji Health Group Private Limited (NOT yet incorporated).
- **Current recommended legal stance:** operate as a sole proprietor under the trade name
  "Bharath Reports"; buy the domain in personal name; do NOT register a company merely to fill a
  form field or before the pilot proves demand.

Registration ladder (cheap → formal):

1. **Udyam/MSME** (sole proprietorship) — free, no name exclusivity.
2. **Municipal trade licence** (Vijayawada) — permission to operate, no exclusivity.
3. **Trademark: BHARATH REPORTS** — real brand protection (Class 42 primary).
4. **OPC / Pvt Ltd incorporation** (e.g. "Bharath Reports Technologies (OPC) Pvt Ltd") — independent
   legal company, ~₹8,000–₹20,000 setup + annual CA/CS compliance. Pvt Ltd needs ≥2 members and ≥2 directors.

---

## 4. Product definition

### The hook

> **Every test. Every family member. One private timeline.**
> Text health records stay free. Report images are never required.

Deliberately avoid publicly promising "forever" — you cannot guarantee perpetual free service, and
privacy law may require deletion on consent withdrawal.

### Core product model

One user maintains records for: self, children, elderly parents, spouse/other adults (after consent),
and family members without smartphones.

Roles (V1 implements only the first two):

| Role | Capability |
|---|---|
| Owner | Controls their own profile |
| Family manager | Adds/edits a dependent's records |
| Contributor | Add records only (later) |
| Viewer | Read-only (later) |
| Guardian | Manages a child's profile + consent |
| Emergency viewer | Sees only blood group, allergies, conditions, medicines (later) |

**Family/authorization rule (important, legally driven):**
- No "invitation" required to create a folder; but an adult's identifiable data must not be silently
  stored or shared. Use a lightweight OTP approval + revoke-access button before giving that adult
  access or sharing with doctors.
- Minors: parent/guardian manages the profile; guardian relationship recorded.
- The platform must NOT claim to be a hospital EHR or medical-advice source. Uploads are "user-controlled
  storage" and are NOT verified as medically relevant — but calling them "general storage" does not
  change their legal classification as personal data.

### V1 scope (in)

- Phone/OTP login (email magic link for internal testing first)
- Personal + family profiles
- Manual report entry: test name, date, result, unit, reference range, notes; multiple values per report
- Searchable chronological timeline
- Health summary card: name, DOB/age, blood group, allergies, conditions, current medicines, emergency contact
- Edit / delete / export
- Account deletion (all data)
- Row-level security (one user can never read another's records)
- Audit/consent records

### V1 scope (out — deferred)

Image/PDF storage, OCR, AI interpretation, ABHA integration, doctor accounts, public sharing links,
appointment booking, payments, and recommendations. A later "scan locally, save only the result"
on-device OCR is a strong differentiator (image never reaches the server).

---

## 5. Decisions already made (with rationale)

| Decision | Choice | Why |
|---|---|---|
| Brand name | Bharath Reports (Blue Arrow = codename) | Memorable, matches "Bharath" family, easy to say |
| Domain | `bharathreports.com` | Easiest to type/say/remember; better email identity |
| Email hosting | **Skip** GoDaddy/Titan & Wix Core; use Zoho Mail Free later | Renewal pricing traps; domain registration is independent |
| Website builder | **Not** Wix Core | Lock-in, unsuitable for health-data DB; HIPAA config only on higher plans |
| Trademark | File word mark **BHARATH REPORTS**, Class 42, ₹4,500, individual, "proposed to be used" | Secures early date cheaply; postpone only due to cost |
| Company | Don't incorporate yet | Pilot first; incorporate parent entity before real public data |
| Backend | Supabase (Mumbai `ap-south-1`), PostgreSQL + RLS + Auth | Indian data residency, DB-level access control |
| Frontend/hosting | Next.js + TypeScript + PWA shell on Vercel Pro | Works with Wix-managed `app` DNS; public rendering/previews, but authenticated health data is client-to-Supabase only under the Vercel DPA boundary |
| SMS | MSG91 (alt: Exotel) via DLT, custom Supabase SMS hook | India-focused, DLT guidance, API |
| Adopt OSS? | Use **MediKeep** as design/data-model reference; build a smaller app | Full MediKeep backend is too big for a text-first product |
| Positioning | Record-keeping only, never diagnosis/treatment | Avoids CDSCO medical-device classification |

---

## 6. Legal & compliance (India) — key points

### DPDP (Digital Personal Data Protection) — Act 2023 / Rules 2025
- Being phased in. Most operational obligations effective **May 2027**; Data Protection Board provisions already operational.
- Consent must be **specific, informed, affirmative, withdrawable** (with comparable ease).
- Separate consent for: account creation vs marketing; channel consent (SMS/WhatsApp/email); PHR/account consent; adult family-member authorization.
- Parental/guardian consent for children.
- Build now: plain-language privacy notice, data minimisation, export/correction/deletion, withdrawal,
  retention policy, vendor/processor agreements, encryption in transit + at rest, DB access controls,
  family access history, breach-response process, named grievance contact, no behavioural advertising /
  selling of health data.

### CERT-In
- Obtain current Indian counsel/operations advice before asserting incident-reporting, log-retention, or India-residency duties. Log security events without medical values; the database audit ledger is not itself a compliance log.

### Trademark
- Search cleared: **no exact "BHARATH REPORTS" in Class 42**; 44 phonetic results, none confusingly close.
- File: **TM-A, word mark, Class 42, Individual applicant, "Proposed to be used", self-filing, ₹4,500**.
- Class 42 spec (recommended): *"Software as a service (SaaS) featuring software for the electronic storage,
  organisation, management, retrieval and export of personal health records and medical reports…"*
- Don't claim "used since"; don't use ® until registration granted (use ™ after filing).
- Class 44 only if medical consultations/diagnostics later; Class 9 only for a downloadable app.

### SMS / TRAI / DLT
- Promotional bulk SMS needs: Principal Entity (PE) registration on a DLT portal, a registered
  alphanumeric header (e.g. `BHARPT`), and registered content templates. Never send from a personal SIM.
- Message categories: promotional (early-access invite), transactional/OTP, service (account notices) —
  register separate templates for each.
- Example invite: `Bharath Reports: Your early-access link is ready. Register: {approved_link}. Withdraw: {optout_link}`
- Keep marketing DB **separate** from the health-record DB.

### CDSCO
- Stay a record-keeping product. Interpreting results / predicting disease / recommending treatment
  would require reassessment as medical-device software under Medical Devices Rules.

---

## 7. Recommended tech stack

| Layer | Choice |
|---|---|
| Frontend | Next.js + React + TypeScript, PWA, Tailwind, mobile-first, app shell cached offline (**never** cache authenticated/RSC/medical responses) |
| Backend | Supabase hosted in Mumbai (`ap-south-1`) — PostgreSQL, Auth, RLS, Edge Functions, audit tables |
| Plan | Supabase **Pro** for real health data (US$25/mo: automated daily 7-day backups); free plan has no backups and pauses |
| Auth | Public pilot: mobile OTP; internal: email magic link; recovery via verified email; custom SMS hook |
| Hosting | Vercel Pro static/CSR app shell; sanitized Functions pinned to Mumbai `bom1`; Wix DNS; private GitHub; no medical data in Vercel functions/logs/analytics |
| Email | Zoho Mail Free for human mail (`hello@`, `support@`, `privacy@`, `admin@`); separate transactional service (Amazon SES/Resend/Postmark) for system mail |
| SMS | MSG91 (alt: Exotel), rates ~₹0.25/SMS at low volume |
| Source control | Private GitHub |

Environments: local and protected Vercel previews use a separate synthetic-only Supabase dev project; production uses a separate Supabase Pro project. Never expose production values to untrusted preview builds or copy real user data into dev.

### Database tables (planned)

`users`, `persons`, `families`, `family_memberships`, `reports`, `report_results`, `medications`,
`conditions`, `allergies`, `audit_events`, `consents`, `invitations`, `outreach_contacts`,
`sms_messages`, `deletion_requests`.

Key modelling rule: a **person** is the subject of records; a **user** is someone who can log in.
Children/parents get `person` records without accounts. Every medical table carries `person_id`;
RLS policies verify the logged-in user has permission for that person.

---

## 8. Product flows

### Onboarding (target: dashboard within ~1 minute)

1. User opens SMS link → landing page ("Your family's health reports, permanently organised.")
2. Phone number (prefilled from campaign) → OTP → account created (phone = primary login, no password)
3. Short consent screen (plain language; language preference: English / తెలుగు / ಕನ್ನಡ / हिंदी)
4. Create first profile: Name, DOB/age, Sex, Relationship: Myself (everything else optional)
5. First-action screen: **Enter a report / Upload a document / Add a family member**
6. Manual report entry: date → lab name (opt) → test name → result → unit → reference range (opt) → add another test → save
7. Upload (deferred): camera/gallery/file → member → title → date → category → save
8. Add family member: name/label, relationship, DOB (opt), adult/child, phone (opt) — profile created immediately
   - Child: guardian confirmation checkbox
   - Adult: "I confirm this person has authorised me…"; independent access via OTP approval link later
9. Dashboard: family cards (Myself, Mother, Father, Child, +Add member) → summary, medicines, allergies, conditions, recent reports, timeline → always a prominent **+ Add health record**

### Landing page (root vs /start vs /login)

- Root page = **compact explanation + login** (like DigiLocker / banking login), NOT a blank login box.
  Visitor must understand within 5s: what it is, why useful, is it trustworthy, what "Continue" does.
- `bharathreports.com/start` for SMS users (promotional context).
- `bharathreports.com/login` for returning users.
- Collect only: mobile number, preferred language, 18+ confirmation, consent. No email/address/Aadhaar/diagnosis.

---

## 9. Marketing & SMS strategy (Vijayawada pilot)

### Legal phone-number acquisition (opt-in, never lists)
Good: QR posters at labs/pharmacies/clinics (with written permission); apartment associations; health camps
with digital consent; local IG/FB ads → opt-in page; resident/senior groups; referrals; website pilot form.
Bad: hospital/college registers, pharmacy/lab customer DBs, scraped WhatsApp groups, Truecaller, purchased
lists, random ranges, repurposed electoral data, or entering another person's number.

Keep recruitment **visibly separate from clinical care** (patients must never feel registration affects treatment).

### DLT setup sequence
1. Establish "Bharath Reports" operating identity (sole proprietor).
2. Get documents accepted by chosen DLT portal (Udyam/PAN/address proof).
3. Buy dedicated support SIM (NOT for bulk sending).
4. Register as Principal Entity → get PE ID (≤7 days).
5. Reserve header (`BHRPTS`/`BHARPT`).
6. Choose SMS gateway (MSG91), map PE–telemarketer chain.
7. Register consent + message templates (promotional, OTP, service).
8. Build consent form + opt-out page.
9. Collect first 25–50 consents.
10. Send controlled pilot.

Consent record fields: mobile, source/campaign ID, exact consent text/version, timestamp, channel(s),
IP evidence, withdrawal status, last message sent.

### Pilot metrics
Registration completed, first report entered, seven-day retention, opt-outs, complaints, delivery/clicks.
Pause immediately if consent provenance is uncertain or complaints rise.

---

## 10. Open-source reuse decision (binding 2026-08-21)

The executable authority is [`docs/plan/UPSTREAM-REUSE-PLAN.md`](docs/plan/UPSTREAM-REUSE-PLAN.md). It pins MediKeep `0638d50e…` (Apache-2.0), Health Samurai PHR `b2f88ca3…` (MIT), Medplum `b29db2f4…` / packages `5.1.31` (Apache-2.0), and the Nirmitee ABDM examples `3bb42ccf…` (MIT). It defines sparse-clone paths, exact Bharath Reports targets, reuse classifications, exclusions, subagent prompts, provenance, tests, and acceptance gates.

The binding decision is to keep Next.js + Supabase Auth/RLS and reuse the maximum compatible frontend/domain code behind Blue Arrow's typed browser data layer. MediKeep is the primary UI/form/report/export donor; Health Samurai supplies patient-chart, generic health CRUD, summary and FHIR structure; Medplum supplies maintained FHIR types; ABDM examples remain deferred synthetic fixtures. Every copied/adapted file requires an adaptation-log entry and retained notice.

Upstream authentication, backends, migrations, server routes, permission checks, storage, logging, uploads/OCR, AI, clinician/admin workflows, and other out-of-scope features are prohibited. Fasten, OpenEMR, OpenMRS/Bahmni, CDAC MyHealthRecord, and HealthLog are not implementation donors because of archive status, licensing, institutional scope, or stack mismatch.

### Superseded broad GitHub scan (historical context only)

| Rank | Project | Fit | Notes |
|---|---|---:|---|
| 1 | MediKeep | 9/10 | React + FastAPI + PostgreSQL, PWA, Docker, Apache-2.0, ~959 commits. Best adoption base — but isolate access in app layer, needs RLS audit |
| 2 | Medplum | 7/10 | FHIR-native, fine-grained access, great foundation — but you must build the patient UI |
| 3 | Mere Medical | 6/10 | Privacy-first/offline PHR; mainly single-browser; borrow timeline/offline ideas |
| 4 | Anamnesis | 5/10 | Nice PWA but single-family (~4 patients), AI-coordinator admin model |
| 5 | Fasten OnPrem | 4/10 | Good PHR but archived, unfinished multi-user, GPL-3.0 |
| Avoid | OwnChart | — | PolyForm Noncommercial licence blocks future commercial use |
| Avoid | OpenEMR/OpenMRS/Bahmni | — | Too large, institution-oriented |
| Avoid | Blockchain health wallets | — | Prototypes, needless complexity |

**Final decision:** because the product is text-first and family-centric, do **not** adopt the full
MediKeep backend. Borrow its record categories + UI ideas, but build a smaller managed app on Supabase
with database-level family permissions (safer and cheaper).

MediKeep features to keep: account/login, one "self" patient profile, health summary, lab reports,
medications, allergies, conditions, visits, timeline, search, export + account deletion, admin user
management, audit logs, backups. Hide: insurance, equipment, injuries, family/caregiver sharing (reimplement),
Paperless/Papra, AI interpretation, US lab parsers, treatment planning.

---

## 11. Current repo state

- **What exists:** a responsive one-page **landing-page prototype** (Next.js) plus the authoritative local Supabase SQL foundation: tables, fixed-search-path helpers/RPCs, triggers, FORCE RLS, least-privilege grants, typed Drizzle mirror, and multi-user isolation/HTTP claim tests. No cloud project is linked and product authentication/UI flows are not live.
- **Key files:**
  - `app/page.tsx` — page content, sections, login dialog
  - `app/globals.css` — brand colours/typography (plum palette)
  - `public/bharath-reports-logo.png` / `bharath-reports-mark.png` — logos
  - `supabase/` — authoritative schema, policies, grants, seed, runbook, and tests
  - `docs/plan/UPSTREAM-REUSE-PLAN.md` — binding next-move donor/replication plan
  - `bharath-reports-landing.zip` — original archive
  - `output/chatgpt-shares/` — full extracted chat transcripts (`.md` + `.json`) + `index.json`
- **Run locally:** `npm install && npm run dev`
- **Not built yet:** browser Supabase product client, OTP delivery/login, onboarding, authenticated app shell, family/report/summary/search/export/deletion UI, cloud environment, or real-data permission.

---

## 12. Recommended launch roadmap

**Project's next engineering move:** execute `UP0`, then `UP1`, before donor-assisted feature work. `UP0` creates reproducible pinned clones and provenance; `UP1` establishes the client-only Mantine/Supabase boundary. The remaining product slices then follow `docs/plan/UPSTREAM-REUSE-PLAN.md` in order.

1. Build and test the synthetic-data PWA (Vercel generated URL + Supabase development project).
2. Finalise public name + trademark search (done: clear in Class 42).
3. Incorporate parent entity (Sri Balaji Health Group Pvt Ltd) before real public data.
4. Prepare privacy notice, consent text, terms, deletion + breach procedures.
5. Configure production Supabase in Mumbai (Pro plan).
6. Complete DLT + MSG91 registration (PE, header, templates).
7. Recruit 30–50 adults entirely through opt-in channels.
8. Run a 7-day pilot.
9. Measure: users who save ≥1 test and add ≥1 family member.
10. Only then consider on-device OCR and paid image storage.

**Immediate next actions** (from the "domain secured" session):
- Execute `UP0` from `docs/plan/TASKS.md`; this is the next engineering move and precedes donor-code feature work.
- Enable 2FA, transfer lock, auto-renew + WHOIS privacy on the registrar account; keep invoice.
- File trademark (or consciously defer — the ₹4,500/₹9,000 assignment fee was the stated reason for deferral).
- Put up a temporary "Coming soon" page.
- Build the pilot app.

---

## 13. Open questions / things to verify later

- Exact renewal pricing if any paid plan is ever used.
- DLT portal document list for a sole proprietor (varies by operator).
- Whether Zoho Mail Free tier is still offered for Indian accounts (and IMAP support).
- Final SMS sender header availability (`BHARPT` vs `BHRPTS`).
- Class 44 / Class 9 trademark filings if the product later adds consultations or a native app.
- MediKeep cross-user isolation audit if it is ever adopted for reference code.

---

## 14. Source links (original sessions)

Full transcripts saved under `output/chatgpt-shares/`:

| # | Topic | URL |
|---|---|---|
| 01 | Adult authorization rules / DPDP consent | chatgpt.com/share/6a85c0d5-65e0-83e9-b9a1-2310518c9892 |
| 02 | Brand name recommendation | chatgpt.com/share/6a85c100-8c38-83ee-af3a-e5750e573802 |
| 03 | Email hosting choice | chatgpt.com/share/6a85c114-e92c-83ee-a315-0c2f72068db9 |
| 04 | Next steps after domain | chatgpt.com/share/6a85c12f-4e84-83ee-a7a0-9ac9e6c1a0b0 |
| 05 | Bulk SMS strategy + DLT | chatgpt.com/share/6a85c13d-dae4-83ee-b791-c5cbeb427095 |
| 06 | Landing page plan | chatgpt.com/share/6a85c14c-4214-83ee-b4bc-9291fa4ef2a7 |
| 07 | Logo ideas + brand palette | chatgpt.com/share/6a85c18b-a2ac-83e8-aa4a-bb1ba15d7086 |
| 08 | GitHub project search + launch blueprint | chatgpt.com/share/6a85bff5-14b8-83ee-8810-0cb3a42252bf |
| 09 | Domain comparison + trademark filing | chatgpt.com/share/6a85c122-75e4-83ee-b7f7-b645fddc7b4c |
