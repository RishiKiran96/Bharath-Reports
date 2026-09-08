// UI strings for the self-hosted app slice, exposed through one t() helper.
//
// This module carries the canonical English fallback map plus complete
// Telugu and Kannada dictionaries, all exposed through t() with dotted keys.
// Keys are parity-checked in tests. Canonical test names, units and panel
// medical nouns are NOT translated (they stay inline in the catalog).
//
// No browser storage here: language comes from lib/preferences/language (the
// reviewed br-lang helper). No secrets, no network, pure string lookup.

import { getLanguage, type AppLang } from "../preferences/language.ts";

/** English (canonical) strings. Values may contain {var} placeholders. */
const EN: Record<string, string> = {
  // ── Login ──────────────────────────────────────────────────────
  "login.title": "Sign in",
  "login.subtitle": "Use your mobile number and your invite code.",
  "login.phoneLabel": "Mobile number",
  "login.inviteLabel": "Invite code",
  "login.invitePlaceholder": "Invite code",
  "login.continue": "Continue",
  "login.checking": "Checking…",
  "login.otp.title": "Enter your code",
  "login.otp.subtitle":
    "Enter the one-time code for {phone}. Codes are delivered to you outside this app — this screen never displays or auto-fills one.",
  "login.otp.label": "One-time code",
  "login.otp.placeholder": "6-digit code",
  "login.verify": "Verify and continue",
  "login.verifying": "Verifying…",
  "login.useDifferentNumber": "Use a different number",
  "login.note.credentials":
    "Sign-in needs an invite. Right now this is a synthetic pilot: this app does not send SMS and no real health data is stored. Your one-time code comes from the pilot operator outside this app.",
  "login.note.otp": "Synthetic pilot — no code is auto-filled and none is displayed here.",
  "login.brand.home": "Bharath Reports — home",

  // ── Errors (shared across screens) ─────────────────────────────
  "error.login.tooMany": "Too many attempts. Please wait and try again later.",
  "error.login.unavailable": "Sign-in is unavailable right now. Please try again later.",
  "error.login.start": "Could not start sign-in. Check your number and invite, then try again.",
  "error.login.verifyFailed": "That code did not verify. Request a new code and try again.",
  "error.pickTests": "Pick a test from the list for every result before saving.",
  "error.sanity": "Value looks unusual for {test} — check units or typos",
  "error.serviceUnavailable": "Service unavailable. Try again later.",
  "error.sessionExpired.generic": "Session expired. Please sign in again.",

  // ── Records shell / nav ────────────────────────────────────────
  "records.greeting.word": "Hi",
  "records.loading": "Loading your records…",
  "records.error.title": "Couldn’t load your records. The service may be unavailable.",
  "records.error.tryAgain": "Try again",
  "records.export": "Export your data",
  "records.export.preparing": "Preparing…",
  "records.signOut": "Sign out",
  "records.sessionExpired": "Session expired. Please sign in again.",
  "records.langToggle.label": "Interface language",
  "records.exportError.session": "Session expired. Sign in again to export.",
  "records.exportError.generic": "Export failed. Try again later.",

  // ── Tabs ───────────────────────────────────────────────────────
  "records.tabs.label": "Record sections",
  "records.tabs.allReports": "All reports",
  "records.tabs.familyCare": "Family Care",
  "records.tabs.diabetes": "Diabetes care",
  "records.tabs.hypertension": "Blood pressure",
  "stub.body": "Being designed — coming in the next build wave",

  // ── Profile (first-run) ────────────────────────────────────────
  "records.profile.title": "Create your profile",
  "records.profile.subtitle": "One profile for yourself. Family profiles are not available in this pilot.",
  "records.profile.nameLabel": "Your name",
  "records.profile.dobLabel": "Date of birth (optional)",
  "records.profile.consent":
    "I consent to storing my health records here (consent version pilot-v1). This is a synthetic pilot — the consent text is not final legal language, and data may be reset at any time.",
  "records.profile.error.exists": "A self profile already exists for this account.",
  "records.profile.error.generic":
    "Could not save the profile. Check your name and date of birth — future dates aren’t allowed.",
  "records.profile.saved": "Profile saved.",
  "records.profile.create": "Create profile",
  "records.profile.saving": "Saving…",

  // ── Reports area / empty state ─────────────────────────────────
  "records.empty.title": "No reports exist yet. Click + to add your first report",
  "records.empty.addFirst": "Add your first report",
  "records.reports.title": "Reports",
  "records.reports.sub.none": "Fill the form below to add your first report.",
  "records.reports.sub.one": "1 report, newest first.",
  "records.reports.sub.many": "{count} reports, newest first.",
  "records.reports.add": "Add a report",
  "records.reports.closeForm": "Close the add-report form",
  "records.reports.saved": "Report saved.",
  "records.reports.saveError":
    "Could not save the report. Check the details — the date must not be in the future, and every result needs a test name and value.",
  "records.reports.deleteError": "Could not delete the report. Try again.",

  // ── Reports table ──────────────────────────────────────────────
  "records.table.searchPlaceholder": "Search reports, tests, dates, names…",
  "records.table.searchLabel": "Search reports",
  "records.table.caption": "Stored reports, newest first",
  "records.table.head.report": "Report",
  "records.table.head.date": "Date",
  "records.table.head.lab": "Lab",
  "records.table.head.tests": "Tests",
  "records.table.head.expand": "Expand or collapse",
  "records.table.head.actions": "Actions",
  "records.table.noMatch": "No reports match your search.",
  "records.table.expand": "Expand details for {title}",
  "records.table.collapse": "Collapse details for {title}",
  "records.table.delete": "Delete",
  "records.table.deleting": "Deleting…",
  "records.table.deleteAria": "Delete report {title} ({id})",
  "records.table.edit": "Edit",
  "records.table.editAria": "Edit report {title} ({id})",
  "records.table.detail.results": "Test results",
  "records.table.detail.notes": "Notes",
  "records.table.detail.none": "No test results recorded.",
  "records.table.refPrefix": "ref",

  // ── Add / edit report form ─────────────────────────────────────
  "form.willSave": "Will be saved as:",
  "form.editingNote": "Editing an existing report — saving will update it.",
  "form.dateLabel": "Report date",
  "form.today": "Today",
  "form.yesterday": "Yesterday",
  "form.quickDate": "Quick date select",
  "form.labLabel": "Lab name (optional)",
  "form.resultsLegend": "Test results",
  "form.testLabel": "Test name",
  "form.testPlaceholder": "Type to search the test catalog…",
  "form.testNoMatch": "No catalog test matches “{query}”.",
  "form.valueLabel": "Value",
  "form.valueAria": "Value for {test}",
  "form.unitLabel": "Unit",
  "form.unitAria": "Unit for {test}",
  "form.rangeLabel": "Reference range",
  "form.rangeAria": "Reference range for {test}",
  "form.autoBadge": "auto",
  "form.autoAria": "Auto-filled from the catalog — you can edit it",
  "form.addRow": "Add result row",
  "form.removeRow": "Remove row",
  "form.changeTest": "Change test (currently {name})",
  "form.pickTest": "Pick a test…",
  "form.save": "Save report",
  "form.saving": "Saving…",
  "form.cancel": "Cancel",
  "form.notesLabel": "Notes (optional)",
  "form.syntheticNote": "Synthetic pilot — values are text only, no medical interpretation.",

  // ── OCR (add by photo / PDF) ───────────────────────────────────
  "ocr.title": "Add by photo",
  "ocr.subtitle": "Point your camera at a lab report — we’ll pick out the test values for you.",
  "ocr.reassure":
    "This app keeps only the text records you confirm and save. Photos and PDFs are handled transiently by our configured extraction service; we do not verify that service's own retention practices.",
  "ocr.uploadImage": "Upload photo",
  "ocr.takePhoto": "Take photo",
  "ocr.uploadFile": "Upload photo or PDF",
  "ocr.takeFile": "Take photo",
  "ocr.read": "Read report from photo",
  "ocr.reading": "Reading photos…",
  "ocr.status.queued": "Waiting",
  "ocr.status.reading": "Reading…",
  "ocr.status.done": "Added",
  "ocr.status.rejected": "Not a report",
  "ocr.status.error": "Failed",
  "ocr.removePhoto": "Remove photo {name}",
  "ocr.pdfTooBig": "That PDF is too large — the limit is 10 MB.",
  "ocr.badFile": "That file isn’t a valid photo or PDF.",
  "ocr.rejected": "This doesn’t look like a lab report — it wasn’t added.",
  "ocr.brokenImage": "Couldn’t read the photo. Try again.",
  "ocr.retry": "Retry",
  "ocr.retryAria": "Retry reading {name}",
  "ocr.error.session": "Session expired. Please sign in again.",
  "ocr.error.tooMany": "Too many photos in a short time — wait a moment and try again.",
  "ocr.error.busy": "The reading service is busy. Try again in a moment.",
  "ocr.error.format": "That photo format isn’t supported.",
  "ocr.error.generic": "Couldn’t read this photo. Try again.",
  "error.ocr.pdfNoText":
    "This PDF looks like scanned images only — upload clear page photos or enter the text manually.",
  "error.ocr.pdfTooLong":
    "That document is too long to process in one go — please split it into shorter reports.",
  "error.ocr.monthlyLimit":
    "You’ve reached your monthly OCR allowance — enter the report manually or come back next month.",
  "error.ocr.busy":
    "The extraction service is busy right now — please try again in a little while.",
  "ocr.drafts.label": "Reports read from photos — review before saving",
  "ocr.draft.review": "Review report",
  "ocr.draft.new": "New",
  "ocr.draft.edited": "Edited",
  "ocr.draft.dateLabel": "Report date",
  "ocr.draft.labLabel": "Lab name (optional)",
  "ocr.draft.resultsCaption": "Extracted test results — edit before saving",
  "ocr.draft.head.test": "Test (pick from list)",
  "ocr.draft.head.value": "Value",
  "ocr.draft.head.unit": "Unit",
  "ocr.draft.head.range": "Reference range",
  "ocr.draft.head.remove": "Remove",
  "ocr.draft.removeResult": "Remove result {index}",
  "ocr.draft.save": "Save report",
  "ocr.draft.saveError": "Couldn’t save this report. Try again.",
  "ocr.draft.discard": "Discard",

  // ── Family Care ────────────────────────────────────────────────
  "family.title": "Family Care",
  "family.subtitle":
    "Share your code or link a family member to your care circle. Linking does not share any medical records yet.",
  "family.memberCode.label": "Your share code",
  "family.memberCode.unavailable": "Share code isn’t available yet — try again in a moment.",
  "family.copy": "Copy",
  "family.copied": "Copied!",
  "family.copyError": "Couldn’t copy automatically — select the code and copy it manually.",
  "family.members.label": "Members ({count})",
  "family.members.empty": "No members linked yet.",
  "family.limitNote": "3 members — premium will allow more",
  "family.linked": "Linked {date}",
  "family.addExisting": "Add existing",
  "family.codePlaceholder": "Enter member code",
  "family.linkMember": "Link member",
  "family.linking": "Linking…",
  "family.addNew": "Add a new member",
  "family.phoneLabel": "Mobile number",
  "family.sendCode": "Send code",
  "family.sending": "Sending…",
  "family.nameLabel": "Name",
  "family.otpLabel": "One-time code",
  "family.otpPlaceholder": "6-digit code",
  "family.verifyAndLink": "Verify and link",
  "family.verifying": "Verifying…",
  "family.back": "Back",
  "family.linked.status": "Member linked.",
  "family.remove": "Remove",
  "family.confirm.title": "Remove member",
  "family.confirm.body": "Remove {name} from your family list? Their own account and records are untouched.",
  "family.confirm.yes": "Remove member",
  "family.confirm.no": "Cancel",
  "family.error.unknownCode": "That code doesn’t match anyone. Check it and try again.",
  "family.error.duplicate": "Already linked — or that’s your own code.",
  "family.error.limit": "You’ve reached the 3-member limit.",
  "family.error.sendCode": "Couldn’t send the code. Check the number and try again.",
  "family.error.verify": "That code did not verify. Try again.",
  "family.error.remove": "Couldn’t remove the member. Try again.",
  "family.error.generic": "Something went wrong. Try again.",

  // ── a11y labels ────────────────────────────────────────────────
  "a11y.close": "Close",
};

const DICTS: Partial<Record<AppLang, Record<string, string>>> = {
  en: EN,
  te: {
  // ── Telugu ─────────────────────────────────────────────────────
  // ── Login ──
  "login.title": "సైన్ ఇన్ చేయండి",
  "login.subtitle": "మీ మొబైల్ నంబర్ మరియు ఆహ్వాన కోడ్ ఉపయోగించండి.",
  "login.phoneLabel": "మొబైల్ నంబర్",
  "login.inviteLabel": "ఆహ్వాన కోడ్",
  "login.invitePlaceholder": "ఆహ్వాన కోడ్",
  "login.continue": "కొనసాగించు",
  "login.checking": "తనిఖీ చేస్తోంది…",
  "login.otp.title": "మీ కోడ్ నమోదు చేయండి",
  "login.otp.subtitle":
    "{phone} కోసం వన్-టైమ్ కోడ్ నమోదు చేయండి. కోడ్‌లు ఈ యాప్ వెలుపల మీకు పంపబడతాయి — ఈ స్క్రీన్ ఎప్పుడూ ఒకదాన్ని చూపించదు లేదా స్వయంచాలకంగా నింపదు.",
  "login.otp.label": "వన్-టైమ్ కోడ్",
  "login.otp.placeholder": "6 అంకెల కోడ్",
  "login.verify": "ధృవీకరించి కొనసాగించు",
  "login.verifying": "ధృవీకరిస్తోంది…",
  "login.useDifferentNumber": "వేరే నంబర్ ఉపయోగించండి",
  "login.note.credentials":
    "సైన్-ఇన్‌కు ఆహ్వానం అవసరం. ప్రస్తుతం ఇది సింథటిక్ పైలట్: ఈ యాప్ SMS పంపదు మరియు నిజమైన ఆరోగ్య డేటా ఏదీ నిల్వ చేయబడదు. మీ వన్-టైమ్ కోడ్ పైలట్ ఆపరేటర్ నుండి ఈ యాప్ వెలుపల వస్తుంది.",
  "login.note.otp": "సింథటిక్ పైలట్ — కోడ్ స్వయంచాలకంగా నింపబడదు మరియు ఇక్కడ ఏదీ చూపించబడదు.",
  "login.brand.home": "భారత్ రిపోర్ట్స్ — హోమ్",

  // ── Errors ──
  "error.login.tooMany": "చాలా ప్రయత్నాలు. దయచేసి కొంచెం సేపు ఆగి మళ్లీ ప్రయత్నించండి.",
  "error.login.unavailable": "సైన్-ఇన్ ప్రస్తుతం అందుబాటులో లేదు. దయచేసి తర్వాత మళ్లీ ప్రయత్నించండి.",
  "error.login.start": "సైన్-ఇన్ ప్రారంభించడం సాధ్యపడలేదు. మీ నంబర్ మరియు ఆహ్వానాన్ని తనిఖీ చేసి, మళ్లీ ప్రయత్నించండి.",
  "error.login.verifyFailed": "ఆ కోడ్ ధృవీకరించబడలేదు. కొత్త కోడ్ కోరి మళ్లీ ప్రయత్నించండి.",
  "error.pickTests": "సేవ్ చేయడానికి ముందు ప్రతి ఫలితానికి జాబితా నుండి ఒక పరీక్షను ఎంచుకోండి.",
  "error.sanity": "{test} కు విలువ అసాధారణంగా కనిపిస్తోంది — యూనిట్లు లేదా టైపోలను తనిఖీ చేయండి",
  "error.serviceUnavailable": "సేవ అందుబాటులో లేదు. తర్వాత మళ్లీ ప్రయత్నించండి.",
  "error.sessionExpired.generic": "సెషన్ గడువు ముగిసింది. దయచేసి మళ్లీ సైన్ ఇన్ చేయండి.",

  // ── OCR error additions ──
  "error.ocr.pdfNoText":
    "ఈ PDF స్కాన్ చేసిన చిత్రాలను మాత్రమే కలిగి ఉందట — స్పష్టమైన పేజీ ఫోటోలను అప్‌లోడ్ చేయండి లేదా పాఠ్యాన్ని మాన్యువల్‌గా నమోదు చేయండి.",
  "error.ocr.pdfTooLong":
    "ఆ డాక్యుమెంట్ ఒకేసారి ప్రాసెస్ చేయడానికి చాలా పొడవుగా ఉంది — దయచేసి దాన్ని చిన్న రిపోర్ట్లుగా విభజించండి.",
  "error.ocr.monthlyLimit":
    "మీ నెలవారీ OCR కేటాయింపు పూర్తయింది — రిపోర్ట్‌ను మాన్యువల్‌గా నమోదు చేయండి లేదా తదుపరి నెలలో తిరిగి రండి.",
  "error.ocr.busy":
    "సేకరణ సేవ ప్రస్తుతం బిజీగా ఉంది — కొంచెం సేపు తర్వాత మళ్లీ ప్రయత్నించండి.",

  // ── Records shell / nav ──
  "records.greeting.word": "హాయ్",
  "records.loading": "మీ రికార్డులు లోడ్ అవుతున్నాయి…",
  "records.error.title": "మీ రికార్డులు లోడ్ చేయడం సాధ్యపడలేదు. సేవ అందుబాటులో లేకపోవచ్చు.",
  "records.error.tryAgain": "మళ్లీ ప్రయత్నించండి",
  "records.export": "మీ డేటాను ఎగుమతి చేయండి",
  "records.export.preparing": "సిద్ధమవుతోంది…",
  "records.signOut": "సైన్ అవుట్",
  "records.sessionExpired": "సెషన్ గడువు ముగిసింది. దయచేసి మళ్లీ సైన్ ఇన్ చేయండి.",
  "records.langToggle.label": "ఇంటర్‌ఫేస్ భాష",
  "records.exportError.session": "సెషన్ గడువు ముగిసింది. ఎగుమతి చేయడానికి మళ్లీ సైన్ ఇన్ చేయండి.",
  "records.exportError.generic": "ఎగుమతి విఫలమైంది. తర్వాత మళ్లీ ప్రయత్నించండి.",

  // ── Tabs ──
  "records.tabs.label": "రికార్డు విభాగాలు",
  "records.tabs.allReports": "అన్ని రిపోర్ట్లు",
  "records.tabs.familyCare": "ఫ్యామిలీ కేర్",
  "records.tabs.diabetes": "డయాబెటీస్ నియంత్రణ కేంద్రం",
  "records.tabs.hypertension": "హైపర్‌టెన్షన్ నియంత్రణ కేంద్రం",
  "stub.body": "రూపొందుతోంది — తదుపరి బిల్డ్ వేవ్‌లో వస్తుంది",

  // ── Profile ──
  "records.profile.title": "మీ ప్రొఫైల్ సృష్టించండి",
  "records.profile.subtitle": "మీ కోసం ఒక ప్రొఫైల్. కుటుంబ ప్రొఫైల్‌లు ఈ పైలట్‌లో అందుబాటులో లేవు.",
  "records.profile.nameLabel": "మీ పేరు",
  "records.profile.dobLabel": "పుట్టిన తేదీ (ఐచ్ఛికం)",
  "records.profile.consent":
    "నా ఆరోగ్య రికార్డులను ఇక్కడ నిల్వ చేయడానికి నేను సమ్మతిస్తున్నాను (సమ్మతి సంస్కరణ pilot-v1). ఇది సింథటిక్ పైలట్ — సమ్మతి పాఠ్యం తుది చట్టపరమైన భాష కాదు, మరియు డేటా ఎప్పుడైనా రీసెట్ చేయబడవచ్చు.",
  "records.profile.error.exists": "ఈ ఖాతా కోసం స్వీయ ప్రొఫైల్ ఇప్పటికే ఉంది.",
  "records.profile.error.generic":
    "ప్రొఫైల్ సేవ్ చేయడం సాధ్యపడలేదు. మీ పేరు మరియు పుట్టిన తేదీని తనిఖీ చేయండి — భవిష్యత్ తేదీలు అనుమతించబడవు.",
  "records.profile.saved": "ప్రొఫైల్ సేవ్ అయింది.",
  "records.profile.create": "ప్రొఫైల్ సృష్టించు",
  "records.profile.saving": "సేవ్ చేస్తోంది…",

  // ── Reports area ──
  "records.empty.title": "ఇంకా రిపోర్ట్లు లేవు. మీ మొదటి రిపోర్ట్ జోడించడానికి + క్లిక్ చేయండి",
  "records.empty.addFirst": "మీ మొదటి రిపోర్ట్ జోడించండి",
  "records.reports.title": "రిపోర్ట్లు",
  "records.reports.sub.none": "మీ మొదటి రిపోర్ట్ జోడించడానికి క్రింది ఫారం పూరించండి.",
  "records.reports.sub.one": "1 రిపోర్ట్, కొత్తవి పైన.",
  "records.reports.sub.many": "{count} రిపోర్ట్లు, కొత్తవి పైన.",
  "records.reports.add": "రిపోర్ట్ జోడించండి",
  "records.reports.closeForm": "రిపోర్ట్ జోడించే ఫారం మూసివేయండి",
  "records.reports.saved": "రిపోర్ట్ సేవ్ అయింది.",
  "records.reports.saveError":
    "రిపోర్ట్ సేవ్ చేయడం సాధ్యపడలేదు. వివరాలను తనిఖీ చేయండి — తేదీ భవిష్యత్తులో ఉండకూడదు, మరియు ప్రతి ఫలితానికి పరీక్ష పేరు మరియు విలువ అవసరం.",
  "records.reports.deleteError": "రిపోర్ట్ తొలగించడం సాధ్యపడలేదు. మళ్లీ ప్రయత్నించండి.",

  // ── Reports table ──
  "records.table.searchPlaceholder": "రిపోర్ట్లు, పరీక్షలు, తేదీలు, పేర్లు వెతకండి…",
  "records.table.searchLabel": "రిపోర్ట్లను వెతకండి",
  "records.table.caption": "నిల్వ చేసిన రిపోర్ట్లు, కొత్తవి పైన",
  "records.table.head.report": "రిపోర్ట్",
  "records.table.head.date": "తేదీ",
  "records.table.head.lab": "ల్యాబ్",
  "records.table.head.tests": "పరీక్షలు",
  "records.table.head.expand": "విస్తరించు లేదా కుదించు",
  "records.table.head.actions": "చర్యలు",
  "records.table.noMatch": "మీ వెతుకులాటకు సరిపోయే రిపోర్ట్‌లు లేవు.",
  "records.table.expand": "{title} వివరాలను విస్తరించండి",
  "records.table.collapse": "{title} వివరాలను కుదించండి",
  "records.table.delete": "తొలగించు",
  "records.table.deleting": "తొలగిస్తోంది…",
  "records.table.deleteAria": "{title} ({id}) రిపోర్ట్ తొలగించండి",
  "records.table.edit": "సవరించు",
  "records.table.editAria": "{title} ({id}) రిపోర్ట్ సవరించండి",
  "records.table.detail.results": "పరీక్ష ఫలితాలు",
  "records.table.detail.notes": "గమనికలు",
  "records.table.detail.none": "పరీక్ష ఫలితాలు నమోదు కాలేదు.",
  "records.table.refPrefix": "ref",

  // ── Add / edit report form ──
  "form.willSave": "ఇలా సేవ్ అవుతుంది:",
  "form.editingNote": "ఇప్పటికే ఉన్న రిపోర్ట్ సవరిస్తున్నారు — సేవ్ చేస్తే అది నవీకరించబడుతుంది.",
  "form.dateLabel": "రిపోర్ట్ తేదీ",
  "form.today": "ఈరోజు",
  "form.yesterday": "నిన్న",
  "form.quickDate": "త్వరిత తేదీ ఎంపిక",
  "form.labLabel": "ల్యాబ్ పేరు (ఐచ్ఛికం)",
  "form.resultsLegend": "పరీక్ష ఫలితాలు",
  "form.testLabel": "పరీక్ష పేరు",
  "form.testPlaceholder": "పరీక్ష కేటలాగ్‌ను వెతకడానికి టైప్ చేయండి…",
  "form.testNoMatch": "“{query}” కి సరిపోయే కేటలాగ్ పరీక్ష లేదు.",
  "form.valueLabel": "విలువ",
  "form.valueAria": "{test} కు విలువ",
  "form.unitLabel": "యూనిట్",
  "form.unitAria": "{test} కు యూనిట్",
  "form.rangeLabel": "ప్రామాణిక పరిధి",
  "form.rangeAria": "{test} కు ప్రామాణిక పరిధి",
  "form.autoBadge": "auto",
  "form.autoAria": "కేటలాగ్ నుండి స్వయంచాలకంగా నింపబడింది — మీరు సవరించవచ్చు",
  "form.addRow": "ఫలిత వరుస జోడించు",
  "form.removeRow": "వరుస తొలగించు",
  "form.changeTest": "పరీక్ష మార్చు (ప్రస్తుతం {name})",
  "form.pickTest": "ఒక పరీక్ష ఎంచుకోండి…",
  "form.save": "రిపోర్ట్ సేవ్ చేయండి",
  "form.saving": "సేవ్ చేస్తోంది…",
  "form.cancel": "రద్దు చేయండి",
  "form.notesLabel": "గమనికలు (ఐచ్ఛికం)",
  "form.syntheticNote": "సింథటిక్ పైలట్ — విలువలు పాఠ్యం మాత్రమే, వైద్య వివరణ లేదు.",

  // ── OCR ──
  "ocr.title": "ఫోటో ద్వారా జోడించండి",
  "ocr.subtitle": "ల్యాబ్ రిపోర్ట్‌పై కెమెరా చూపించండి — పరీక్ష విలువలను మేము తీస్తాము.",
  "ocr.reassure":
    "ఈ యాప్ మీరు ధృవీకరించి సేవ్ చేసిన పాఠ్య రికార్డులను మాత్రమే నిల్వ చేస్తుంది. ఫోటోలు మరియు PDF లు మా కాన్ఫిగర్ చేసిన సేకరణ సేవ ద్వారా తాత్కాలికంగా ప్రాసెస్ చేయబడతాయి; ఆ సేవ డేటాను ఎలా నిర్వహిస్తుందో మేము హామీ ఇవ్వలేము.",
  "ocr.uploadImage": "ఫోటో అప్‌లోడ్",
  "ocr.takePhoto": "ఫోటో తీయండి",
  "ocr.uploadFile": "ఫోటో లేదా PDF అప్‌లోడ్",
  "ocr.takeFile": "ఫోటో తీయండి",
  "ocr.read": "ఫోటో నుండి రిపోర్ట్ చదవండి",
  "ocr.reading": "ఫోటోలు చదువుతోంది…",
  "ocr.status.queued": "వేచి ఉంది",
  "ocr.status.reading": "చదువుతోంది…",
  "ocr.status.done": "జోడించబడింది",
  "ocr.status.rejected": "రిపోర్ట్ కాదు",
  "ocr.status.error": "విఫలమైంది",
  "ocr.removePhoto": "ఫోటో {name} తొలగించండి",
  "ocr.pdfTooBig": "ఆ PDF చాలా పెద్దది — పరిమితి 10 MB.",
  "ocr.badFile": "ఆ ఫైల్ సరైన ఫోటో లేదా PDF కాదు.",
  "ocr.rejected": "ఇది ల్యాబ్ రిపోర్ట్ లాగా కనిపించదు — జోడించబడలేదు.",
  "ocr.brokenImage": "ఫోటో చదవడం సాధ్యపడలేదు. మళ్లీ ప్రయత్నించండి.",
  "ocr.retry": "మళ్లీ ప్రయత్నించు",
  "ocr.retryAria": "{name} చదవడం మళ్లీ ప్రయత్నించండి",
  "ocr.error.session": "సెషన్ గడువు ముగిసింది. దయచేసి మళ్లీ సైన్ ఇన్ చేయండి.",
  "ocr.error.tooMany": "తక్కువ సమయంలో చాలా ఫోటోలు — కొంచెం ఆగి మళ్లీ ప్రయత్నించండి.",
  "ocr.error.busy": "చదివే సేవ బిజీగా ఉంది. కొంచెం తర్వాత మళ్లీ ప్రయత్నించండి.",
  "ocr.error.format": "ఆ ఫోటో ఫార్మాట్ సపోర్ట్ చేయబడదు.",
  "ocr.error.generic": "ఈ ఫోటో చదవడం సాధ్యపడలేదు. మళ్లీ ప్రయత్నించండి.",
  "ocr.drafts.label": "ఫోటోల నుండి చదివిన రిపోర్ట్లు — సేవ్ చేసే ముందు సమీక్షించండి",
  "ocr.draft.review": "రిపోర్ట్ సమీక్షించండి",
  "ocr.draft.new": "కొత్తది",
  "ocr.draft.edited": "సవరించబడింది",
  "ocr.draft.dateLabel": "రిపోర్ట్ తేదీ",
  "ocr.draft.labLabel": "ల్యాబ్ పేరు (ఐచ్ఛికం)",
  "ocr.draft.resultsCaption": "సేకరించిన పరీక్ష ఫలితాలు — సేవ్ చేసే ముందు సవరించండి",
  "ocr.draft.head.test": "పరీక్ష (జాబితా నుండి ఎంచుకోండి)",
  "ocr.draft.head.value": "విలువ",
  "ocr.draft.head.unit": "యూనిట్",
  "ocr.draft.head.range": "ప్రామాణిక పరిధి",
  "ocr.draft.head.remove": "తొలగించు",
  "ocr.draft.removeResult": "ఫలితం {index} తొలగించండి",
  "ocr.draft.save": "రిపోర్ట్ సేవ్ చేయండి",
  "ocr.draft.saveError": "ఈ రిపోర్ట్ సేవ్ చేయడం సాధ్యపడలేదు. మళ్లీ ప్రయత్నించండి.",
  "ocr.draft.discard": "వదిలివేయండి",

  // ── Family Care ──
  "family.title": "ఫ్యామిలీ కేర్",
  "family.subtitle":
    "మీ కోడ్ షేర్ చేయండి లేదా కుటుంబ సభ్యుని మీ సంరక్షణ వృత్తానికి జోడించండి. జోడింపు ఇంకా ఏ వైద్య రికార్డులను పంచదు.",
  "family.memberCode.label": "మీ షేర్ కోడ్",
  "family.memberCode.unavailable": "షేర్ కోడ్ ఇంకా అందుబాటులో లేదు — కొంచెం తర్వాత మళ్లీ ప్రయత్నించండి.",
  "family.copy": "కాపీ",
  "family.copied": "కాపీ అయింది!",
  "family.copyError": "స్వయంచాలకంగా కాపీ చేయడం సాధ్యపడలేదు — కోడ్‌ను ఎంచుకుని మాన్యువల్‌గా కాపీ చేయండి.",
  "family.members.label": "సభ్యులు ({count})",
  "family.members.empty": "ఇంకా సభ్యులు జోడించబడలేదు.",
  "family.limitNote": "3 మంది సభ్యులు — ప్రీమియంతో మరిన్ని అనుమతించబడతాయి",
  "family.linked": "{date} న జోడించబడింది",
  "family.addExisting": "ఇప్పటికే ఉన్నవారిని జోడించండి",
  "family.codePlaceholder": "సభ్యుని కోడ్ నమోదు చేయండి",
  "family.linkMember": "సభ్యుని జోడించండి",
  "family.linking": "జోడిస్తోంది…",
  "family.addNew": "కొత్త సభ్యుని జోడించండి",
  "family.phoneLabel": "మొబైల్ నంబర్",
  "family.sendCode": "కోడ్ పంపండి",
  "family.sending": "పంపుతోంది…",
  "family.nameLabel": "పేరు",
  "family.otpLabel": "వన్-టైమ్ కోడ్",
  "family.otpPlaceholder": "6 అంకెల కోడ్",
  "family.verifyAndLink": "ధృవీకరించి జోడించండి",
  "family.verifying": "ధృవీకరిస్తోంది…",
  "family.back": "వెనుకకు",
  "family.linked.status": "సభ్యుడు జోడించబడ్డారు.",
  "family.remove": "తొలగించు",
  "family.confirm.title": "సభ్యుని తొలగించండి",
  "family.confirm.body": "{name} ని మీ కుటుంబ జాబితా నుండి తొలగించాలా? వారి స్వంత ఖాతా మరియు రికార్డులకు తాకడం జరగదు.",
  "family.confirm.yes": "సభ్యుని తొలగించండి",
  "family.confirm.no": "రద్దు చేయండి",
  "family.error.unknownCode": "ఆ కోడ్ ఎవరికీ సరిపోలేదు. తనిఖీ చేసి మళ్లీ ప్రయత్నించండి.",
  "family.error.duplicate": "ఇప్పటికే జోడించబడింది — లేదా అది మీ స్వంత కోడ్.",
  "family.error.limit": "మీరు 3 మంది సభ్యుల పరిమితిని చేరుకున్నారు.",
  "family.error.sendCode": "కోడ్ పంపడం సాధ్యపడలేదు. నంబర్ తనిఖీ చేసి మళ్లీ ప్రయత్నించండి.",
  "family.error.verify": "ఆ కోడ్ ధృవీకరించబడలేదు. మళ్లీ ప్రయత్నించండి.",
  "family.error.remove": "సభ్యుని తొలగించడం సాధ్యపడలేదు. మళ్లీ ప్రయత్నించండి.",
  "family.error.generic": "ఏదో తప్పింది. మళ్లీ ప్రయత్నించండి.",

  // ── a11y ──
  "a11y.close": "మూసివేయండి",
  },

  kn: {
  // ── Kannada ────────────────────────────────────────────────────
  // ── Login ──
  "login.title": "ಸೈನ್ ಇನ್ ಮಾಡಿ",
  "login.subtitle": "ನಿಮ್ಮ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಮತ್ತು ಆಹ್ವಾನ ಕೋಡ್ ಬಳಸಿ.",
  "login.phoneLabel": "ಮೊಬೈಲ್ ಸಂಖ್ಯೆ",
  "login.inviteLabel": "ಆಹ್ವಾನ ಕೋಡ್",
  "login.invitePlaceholder": "ಆಹ್ವಾನ ಕೋಡ್",
  "login.continue": "ಮುಂದುವರಿಸಿ",
  "login.checking": "ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ…",
  "login.otp.title": "ನಿಮ್ಮ ಕೋಡ್ ನಮೂದಿಸಿ",
  "login.otp.subtitle":
    "{phone} ಗಾಗಿ ವನ್-ಟೈಮ್ ಕೋಡ್ ನಮೂದಿಸಿ. ಕೋಡ್‌ಗಳನ್ನು ಈ ಆ್ಯಪ್‌ನ ಹೊರಗೆ ನಿಮಗೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ — ಈ ಪರದೆ ಎಂದಿಗೂ ಅದನ್ನು ತೋರಿಸುವುದಿಲ್ಲ ಅಥವಾ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತುಂಬಿಸುವುದಿಲ್ಲ.",
  "login.otp.label": "ವನ್-ಟೈಮ್ ಕೋಡ್",
  "login.otp.placeholder": "6-ಅಂಕಿಯ ಕೋಡ್",
  "login.verify": "ದೃಢೀಕರಿಸಿ ಮುಂದುವರಿಸಿ",
  "login.verifying": "ದೃಢೀಕರಿಸಲಾಗುತ್ತಿದೆ…",
  "login.useDifferentNumber": "ಬೇರೆ ಸಂಖ್ಯೆ ಬಳಸಿ",
  "login.note.credentials":
    "ಸೈನ್-ಇನ್‌ಗೆ ಆಹ್ವಾನ ಬೇಕು. ಪ್ರಸ್ತುತ ಇದು ಸಿಂಥೆಟಿಕ್ ಪೈಲಟ್: ಈ ಆ್ಯಪ್ SMS ಕಳುಹಿಸುವುದಿಲ್ಲ ಮತ್ತು ಯಾವುದೇ ನಿಜವಾದ ಆರೋಗ್ಯ ಡೇಟಾ ಸಂಗ್ರಹಿಸಲಾಗುವುದಿಲ್ಲ. ನಿಮ್ಮ ವನ್-ಟೈಮ್ ಕೋಡ್ ಪೈಲಟ್ ಆಪರೇಟರ್‌ನಿಂದ ಈ ಆ್ಯಪ್‌ನ ಹೊರಗೆ ಬರುತ್ತದೆ.",
  "login.note.otp": "ಸಿಂಥೆಟಿಕ್ ಪೈಲಟ್ — ಕೋಡ್ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತುಂಬಿಸಲುವುದಿಲ್ಲ ಮತ್ತು ಇಲ್ಲಿ ಏನೂ ತೋರಿಸಲಾಗುವುದಿಲ್ಲ.",
  "login.brand.home": "ಭಾರತ್ ರಿಪೋರ್ಟ್ಸ್ — ಮುಖಪುಟ",

  // ── Errors ──
  "error.login.tooMany": "ಹಲವು ಪ್ರಯತ್ನಗಳು. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಕಾಲ ನಿಂತು ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "error.login.unavailable": "ಸೈನ್-ಇನ್ ಪ್ರಸ್ತುತ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "error.login.start": "ಸೈನ್-ಇನ್ ಪ್ರಾರಂಭಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ನಿಮ್ಮ ಸಂಖ್ಯೆ ಮತ್ತು ಆಹ್ವಾನವನ್ನು ಪರಿಶೀಲಿಸಿ, ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "error.login.verifyFailed": "ಆ ಕೋಡ್ ದೃಢೀಕರಿಸಲಾಗಲಿಲ್ಲ. ಹೊಸ ಕೋಡ್ ಕೋರಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "error.pickTests": "ಉಳಿಸುವ ಮೊದಲು ಪ್ರತಿ ಫಲಿತಾಂಶಕ್ಕೆ ಪಟ್ಟಿಯಿಂದ ಒಂದು ಪರೀಕ್ಷೆ ಆಯ್ಕೆ ಮಾಡಿ.",
  "error.sanity": "{test} ಗೆ ಮೌಲ್ಯ ಅಸಾಮಾನ್ಯವಾಗಿ ಕಾಣುತ್ತಿದೆ — ಘಟಕಗಳು ಅಥವಾ ಟೈಪೋಗಳನ್ನು ಪರಿಶೀಲಿಸಿ",
  "error.serviceUnavailable": "ಸೇವೆ ಲಭ್ಯವಿಲ್ಲ. ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "error.sessionExpired.generic": "ಸೆಷನ್ ಅವಧಿ ಮುಗಿದಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.",

  // ── OCR error additions ──
  "error.ocr.pdfNoText":
    "ಈ PDF ಸ್ಕ್ಯಾನ್ ಮಾಡಿದ ಚಿತ್ರಗಳನ್ನು ಮಾತ್ರ ಹೊಂದಿದೆ — ಸ್ಪಷ್ಟ ಪುಟ ಫೋಟೋಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ಪಠ್ಯವನ್ನು ಕೈಯಿಂದ ನಮೂದಿಸಿ.",
  "error.ocr.pdfTooLong":
    "ಆ ಡಾಕ್ಯುಮೆಂಟ್ ಒಂದೇ ಬಾರಿ ಪ್ರಕ್ರಿಯೆಗೊಳಿಸಲು ತುಂಬಾ ಉದ್ದವಾಗಿದೆ — ದಯವಿಟ್ಟು ಅದನ್ನು ಚಿಕ್ಕ ವರದಿಗಳಾಗಿ ವಿಭಜಿಸಿ.",
  "error.ocr.monthlyLimit":
    "ನಿಮ್ಮ ಮಾಸಿಕ OCR ಕೊಟ್ಟಿಗೆ ಮುಗಿದಿದೆ — ವರದಿಯನ್ನು ಕೈಯಿಂದ ನಮೂದಿಸಿ ಅಥವಾ ಮುಂದಿನ ತಿಂಗಳು ಹಿಂತಿರುಗಿ.",
  "error.ocr.busy":
    "ಹೊರತೆಗೆಯುವಿಕೆ ಸೇವೆ ಪ್ರಸ್ತುತ ಕಾರ್ಯನಿರತವಾಗಿದೆ — ಸ್ವಲ್ಪ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",

  // ── Records shell / nav ──
  "records.greeting.word": "ನಮಸ್ಕಾರ",
  "records.loading": "ನಿಮ್ಮ ದಾಖಲೆಗಳು ಲೋಡ್ ಆಗುತ್ತಿವೆ…",
  "records.error.title": "ನಿಮ್ಮ ದಾಖಲೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಸೇವೆ ಲಭ್ಯವಿಲ್ಲದಿರಬಹುದು.",
  "records.error.tryAgain": "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
  "records.export": "ನಿಮ್ಮ ಡೇಟಾವನ್ನು ರಫ್ತು ಮಾಡಿ",
  "records.export.preparing": "ಸಿದ್ಧವಾಗುತ್ತಿದೆ…",
  "records.signOut": "ಸೈನ್ ಔಟ್",
  "records.sessionExpired": "ಸೆಷನ್ ಅವಧಿ ಮುಗಿದಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
  "records.langToggle.label": "ಇಂಟರ್‌ಫೇಸ್ ಭಾಷೆ",
  "records.exportError.session": "ಸೆಷನ್ ಅವಧಿ ಮುಗಿದಿದೆ. ರಫ್ತು ಮಾಡಲು ಮತ್ತೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
  "records.exportError.generic": "ರಫ್ತು ವಿಫಲವಾಗಿದೆ. ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",

  // ── Tabs ──
  "records.tabs.label": "ದಾಖಲೆ ವಿಭಾಗಗಳು",
  "records.tabs.allReports": "ಎಲ್ಲಾ ವರದಿಗಳು",
  "records.tabs.familyCare": "ಫ್ಯಾಮಿಲಿ ಕೇರ್",
  "records.tabs.diabetes": "ಮಧುಮೇಹ ನಿಯಂತ್ರಣ ಕೇಂದ್ರ",
  "records.tabs.hypertension": "ಅಧಿಕ ರಕ್ತದೊತ್ತಡ ನಿಯಂತ್ರಣ ಕೇಂದ್ರ",
  "stub.body": "ವಿನ್ಯಾಸಗೊಳ್ಳುತ್ತಿದೆ — ಮುಂದಿನ ಬಿಲ್ಡ್ ವೇವ್‌ನಲ್ಲಿ ಬರಲಿದೆ",

  // ── Profile ──
  "records.profile.title": "ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ರಚಿಸಿ",
  "records.profile.subtitle": "ನಿಮಗಾಗಿ ಒಂದು ಪ್ರೊಫೈಲ್. ಕುಟುಂಬ ಪ್ರೊಫೈಲ್‌ಗಳು ಈ ಪೈಲಟ್‌ನಲ್ಲಿ ಲಭ್ಯವಿಲ್ಲ.",
  "records.profile.nameLabel": "ನಿಮ್ಮ ಹೆಸರು",
  "records.profile.dobLabel": "ಹುಟ್ಟಿದ ದಿನಾಂಕ (ಐಚ್ಛಿಕ)",
  "records.profile.consent":
    "ನನ್ನ ಆರೋಗ್ಯ ದಾಖಲೆಗಳನ್ನು ಇಲ್ಲಿ ಸಂಗ್ರಹಿಸಲು ನಾನು ಒಪ್ಪುತ್ತೇನೆ (ಒಪ್ಪಿಗೆ ಆವೃತ್ತಿ pilot-v1). ಇದು ಸಿಂಥೆಟಿಕ್ ಪೈಲಟ್ — ಒಪ್ಪಿಗೆ ಪಠ್ಯವು ಅಂತಿಮ ಕಾನೂನು ಭಾಷೆಯಲ್ಲ, ಮತ್ತು ಡೇಟಾ ಯಾವುದೇ ಸಮಯದಲ್ಲಿ ಮರುಹೊಂದಿಸಬಹುದು.",
  "records.profile.error.exists": "ಈ ಖಾತೆಗೆ ಸ್ವಯಂ ಪ್ರೊಫೈಲ್ ಈಗಾಗಲೇ ಇದೆ.",
  "records.profile.error.generic":
    "ಪ್ರೊಫೈಲ್ ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ನಿಮ್ಮ ಹೆಸರು ಮತ್ತು ಹುಟ್ಟಿದ ದಿನಾಂಕ ಪರಿಶೀಲಿಸಿ — ಭವಿಷ್ಯದ ದಿನಾಂಕಗಳು ಅನುಮತಿಸಲಾಗುವುದಿಲ್ಲ.",
  "records.profile.saved": "ಪ್ರೊಫೈಲ್ ಉಳಿಸಲಾಗಿದೆ.",
  "records.profile.create": "ಪ್ರೊಫೈಲ್ ರಚಿಸಿ",
  "records.profile.saving": "ಉಳಿಸಲಾಗುತ್ತಿದೆ…",

  // ── Reports area ──
  "records.empty.title": "ಇನ್ನೂ ವರದಿಗಳಿಲ್ಲ. ನಿಮ್ಮ ಮೊದಲ ವರದಿ ಸೇರಿಸಲು + ಕ್ಲಿಕ್ ಮಾಡಿ",
  "records.empty.addFirst": "ನಿಮ್ಮ ಮೊದಲ ವರದಿ ಸೇರಿಸಿ",
  "records.reports.title": "ವರದಿಗಳು",
  "records.reports.sub.none": "ನಿಮ್ಮ ಮೊದಲ ವರದಿ ಸೇರಿಸಲು ಕೆಳಗಿನ ಫಾರ್ಮ್ ಭರ್ತಿ ಮಾಡಿ.",
  "records.reports.sub.one": "1 ವರದಿ, ಹೊಸದು ಮೊದಲು.",
  "records.reports.sub.many": "{count} ವರದಿಗಳು, ಹೊಸದು ಮೊದಲು.",
  "records.reports.add": "ವರದಿ ಸೇರಿಸಿ",
  "records.reports.closeForm": "ವರದಿ ಸೇರಿಸುವ ಫಾರ್ಮ್ ಮುಚ್ಚಿ",
  "records.reports.saved": "ವರದಿ ಉಳಿಸಲಾಗಿದೆ.",
  "records.reports.saveError":
    "ವರದಿ ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ — ದಿನಾಂಕ ಭವಿಷ್ಯದಲ್ಲಿರಬಾರದು, ಮತ್ತು ಪ್ರತಿ ಫಲಿತಾಂಶಕ್ಕೆ ಪರೀಕ್ಷೆ ಹೆಸರು ಮತ್ತು ಮೌಲ್ಯ ಬೇಕು.",
  "records.reports.deleteError": "ವರದಿ ಅಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",

  // ── Reports table ──
  "records.table.searchPlaceholder": "ವರದಿಗಳು, ಪರೀಕ್ಷೆಗಳು, ದಿನಾಂಕಗಳು, ಹೆಸರುಗಳನ್ನು ಹುಡುಕಿ…",
  "records.table.searchLabel": "ವರದಿಗಳನ್ನು ಹುಡುಕಿ",
  "records.table.caption": "ಸಂಗ್ರಹಿಸಿದ ವರದಿಗಳು, ಹೊಸದು ಮೊದಲು",
  "records.table.head.report": "ವರದಿ",
  "records.table.head.date": "ದಿನಾಂಕ",
  "records.table.head.lab": "ಪ್ರಯೋಗಾಲಯ",
  "records.table.head.tests": "ಪರೀಕ್ಷೆಗಳು",
  "records.table.head.expand": "ವಿಸ್ತರಿಸಿ ಅಥವಾ ಸಂಕುಚಿಸಿ",
  "records.table.head.actions": "ಕ್ರಿಯೆಗಳು",
  "records.table.noMatch": "ನಿಮ್ಮ ಹುಡುಕಾಟಕ್ಕೆ ಹೊಂದುವ ವರದಿಗಳಿಲ್ಲ.",
  "records.table.expand": "{title} ವಿವರಗಳನ್ನು ವಿಸ್ತರಿಸಿ",
  "records.table.collapse": "{title} ವಿವರಗಳನ್ನು ಸಂಕುಚಿಸಿ",
  "records.table.delete": "ಅಳಿಸಿ",
  "records.table.deleting": "ಅಳಿಸಲಾಗುತ್ತಿದೆ…",
  "records.table.deleteAria": "{title} ({id}) ವರದಿ ಅಳಿಸಿ",
  "records.table.edit": "ಸಂಪಾದಿಸಿ",
  "records.table.editAria": "{title} ({id}) ವರದಿ ಸಂಪಾದಿಸಿ",
  "records.table.detail.results": "ಪರೀಕ್ಷಾ ಫಲಿತಾಂಶಗಳು",
  "records.table.detail.notes": "ಟಿಪ್ಪಣಿಗಳು",
  "records.table.detail.none": "ಯಾವುದೇ ಪರೀಕ್ಷಾ ಫಲಿತಾಂಶಗಳು ದಾಖಲಾಗಿಲ್ಲ.",
  "records.table.refPrefix": "ref",

  // ── Add / edit report form ──
  "form.willSave": "ಹೀಗೆ ಉಳಿಸಲಾಗುತ್ತದೆ:",
  "form.editingNote": "ಅಸ್ತಿತ್ವದಲ್ಲಿರುವ ವರದಿಯನ್ನು ಸಂಪಾದಿಸಲಾಗುತ್ತಿದೆ — ಉಳಿಸಿದರೆ ಅದು ನವೀಕರಿಸಲಾಗುತ್ತದೆ.",
  "form.dateLabel": "ವರದಿ ದಿನಾಂಕ",
  "form.today": "ಇಂದು",
  "form.yesterday": "ನಿನ್ನೆ",
  "form.quickDate": "ತ್ವರಿತ ದಿನಾಂಕ ಆಯ್ಕೆ",
  "form.labLabel": "ಪ್ರಯೋಗಾಲಯ ಹೆಸರು (ಐಚ್ಛಿಕ)",
  "form.resultsLegend": "ಪರೀಕ್ಷಾ ಫಲಿತಾಂಶಗಳು",
  "form.testLabel": "ಪರೀಕ್ಷೆ ಹೆಸರು",
  "form.testPlaceholder": "ಪರೀಕ್ಷಾ ಕ್ಯಾಟಲಾಗ್ ಹುಡುಕಲು ಟೈಪ್ ಮಾಡಿ…",
  "form.testNoMatch": "“{query}” ಗೆ ಹೊಂದುವ ಕ್ಯಾಟಲಾಗ್ ಪರೀಕ್ಷೆ ಇಲ್ಲ.",
  "form.valueLabel": "ಮೌಲ್ಯ",
  "form.valueAria": "{test} ಗೆ ಮೌಲ್ಯ",
  "form.unitLabel": "ಘಟಕ",
  "form.unitAria": "{test} ಗೆ ಘಟಕ",
  "form.rangeLabel": "ಉಲ್ಲೇಖ ಶ್ರೇಣಿ",
  "form.rangeAria": "{test} ಗೆ ಉಲ್ಲೇಖ ಶ್ರೇಣಿ",
  "form.autoBadge": "auto",
  "form.autoAria": "ಕ್ಯಾಟಲಾಗ್‌ನಿಂದ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತುಂಬಿದೆ — ನೀವು ಸಂಪಾದಿಸಬಹುದು",
  "form.addRow": "ಫಲಿತಾಂಶ ಸಾಲು ಸೇರಿಸಿ",
  "form.removeRow": "ಸಾಲು ತೆಗೆದುಹಾರಿಸಿ",
  "form.changeTest": "ಪರೀಕ್ಷೆ ಬದಲಿಸಿ (ಪ್ರಸ್ತುತ {name})",
  "form.pickTest": "ಒಂದು ಪರೀಕ್ಷೆ ಆಯ್ಕೆ ಮಾಡಿ…",
  "form.save": "ವರದಿ ಉಳಿಸಿ",
  "form.saving": "ಉಳಿಸಲಾಗುತ್ತಿದೆ…",
  "form.cancel": "ರದ್ದು ಮಾಡಿ",
  "form.notesLabel": "ಟಿಪ್ಪಣಿಗಳು (ಐಚ್ಛಿಕ)",
  "form.syntheticNote": "ಸಿಂಥೆಟಿಕ್ ಪೈಲಟ್ — ಮೌಲ್ಯಗಳು ಪಠ್ಯ ಮಾತ್ರ, ವೈದ್ಯಕೀಯ ವಿವರಣೆ ಇಲ್ಲ.",

  // ── OCR ──
  "ocr.title": "ಫೋಟೋ ಮೂಲಕ ಸೇರಿಸಿ",
  "ocr.subtitle": "ಪ್ರಯೋಗಾಲಯ ವರದಿಯ ಮೇಲೆ ಕ್ಯಾಮೆರಾ ತೋರಿಸಿ — ಪರೀಕ್ಷಾ ಮೌಲ್ಯಗಳನ್ನು ನಾವು ಹೊರತೆಗೆಯುತ್ತೇವೆ.",
  "ocr.reassure":
    "ಈ ಆ್ಯಪ್ ನೀವು ದೃಢೀಕರಿಸಿ ಉಳಿಸಿದ ಪಠ್ಯ ದಾಖಲೆಗಳನ್ನು ಮಾತ್ರ ಸಂಗ್ರಹಿಸುತ್ತದೆ. ಫೋಟೋಗಳು ಮತ್ತು PDF ಗಳನ್ನು ನಮ್ಮ ಸಂರಚಿಸಿದ ಹೊರತೆಗೆಯುವಿಕೆ ಸೇವೆಯ ಮೂಲಕ ತಾತ್ಕಾಲಿಕವಾಗಿ ಪ್ರಕ್ರಿಯೆಗೊಳಿಸಲಾಗುತ್ತದೆ; ಆ ಸೇವೆ ಡೇಟಾವನ್ನು ಹೇಗೆ ನಿರ್ವಹಿಸುತ್ತದೆ ಎಂಬುದಕ್ಕೆ ನಾವು ಖಾತ್ರಿ ನೀಡಲಾಗುವುದಿಲ್ಲ.",
  "ocr.uploadImage": "ಫೋಟೋ ಅಪ್‌ಲೋಡ್",
  "ocr.takePhoto": "ಫೋಟೋ ತೆಗೆಯಿರಿ",
  "ocr.uploadFile": "ಫೋಟೋ ಅಥವಾ PDF ಅಪ್‌ಲೋಡ್",
  "ocr.takeFile": "ಫೋಟೋ ತೆಗೆಯಿರಿ",
  "ocr.read": "ಫೋಟೋದಿಂದ ವರದಿ ಓದಿ",
  "ocr.reading": "ಫೋಟೋಗಳನ್ನು ಓದಲಾಗುತ್ತಿದೆ…",
  "ocr.status.queued": "ಕಾಯುತ್ತಿದೆ",
  "ocr.status.reading": "ಓದಲಾಗುತ್ತಿದೆ…",
  "ocr.status.done": "ಸೇರಿಸಲಾಗಿದೆ",
  "ocr.status.rejected": "ವರದಿ ಅಲ್ಲ",
  "ocr.status.error": "ವಿಫಲವಾಗಿದೆ",
  "ocr.removePhoto": "ಫೋಟೋ {name} ತೆಗೆದುಹಾರಿಸಿ",
  "ocr.pdfTooBig": "ಆ PDF ತುಂಬಾ ದೊಡ್ಡದಾಗಿದೆ — ಮಿತಿ 10 MB.",
  "ocr.badFile": "ಆ ಫೈಲ್ ಸರಿಯಾದ ಫೋಟೋ ಅಥವಾ PDF ಅಲ್ಲ.",
  "ocr.rejected": "ಇದು ಪ್ರಯೋಗಾಲಯ ವರದಿಯಂತೆ ಕಾಣುತ್ತಿಲ್ಲ — ಸೇರಿಸಲಾಗಿಲ್ಲ.",
  "ocr.brokenImage": "ಫೋಟೋ ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "ocr.retry": "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
  "ocr.retryAria": "{name} ಓದುವುದನ್ನು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
  "ocr.error.session": "ಸೆಷನ್ ಅವಧಿ ಮುಗಿದಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
  "ocr.error.tooMany": "ಕಡಿಮೆ ಸಮಯದಲ್ಲಿ ಹಲವು ಫೋಟೋಗಳು — ಸ್ವಲ್ಪ ಕಾಯುತ್ತಿರಿ ಮತ್ತು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "ocr.error.busy": "ಓದುವ ಸೇವೆ ಕಾರ್ಯನಿರತವಾಗಿದೆ. ಸ್ವಲ್ಪ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "ocr.error.format": "ಆ ಫೋಟೋ ಫಾರ್ಮ್ಯಾಟ್ ಬೆಂಬಲಿಸಲಾಗಿಲ್ಲ.",
  "ocr.error.generic": "ಈ ಫೋಟೋ ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "ocr.drafts.label": "ಫೋಟೋಗಳಿಂದ ಓದಿದ ವರದಿಗಳು — ಉಳಿಸುವ ಮೊದಲು ಪರಿಶೀಲಿಸಿ",
  "ocr.draft.review": "ವರದಿ ಪರಿಶೀಲಿಸಿ",
  "ocr.draft.new": "ಹೊಸದು",
  "ocr.draft.edited": "ಸಂಪಾದಿಸಲಾಗಿದೆ",
  "ocr.draft.dateLabel": "ವರದಿ ದಿನಾಂಕ",
  "ocr.draft.labLabel": "ಪ್ರಯೋಗಾಲಯ ಹೆಸರು (ಐಚ್ಛಿಕ)",
  "ocr.draft.resultsCaption": "ಹೊರತೆಗೆದ ಪರೀಕ್ಷಾ ಫಲಿತಾಂಶಗಳು — ಉಳಿಸುವ ಮೊದಲು ಸಂಪಾದಿಸಿ",
  "ocr.draft.head.test": "ಪರೀಕ್ಷೆ (ಪಟ್ಟಿಯಿಂದ ಆಯ್ಕೆ ಮಾಡಿ)",
  "ocr.draft.head.value": "ಮೌಲ್ಯ",
  "ocr.draft.head.unit": "ಘಟಕ",
  "ocr.draft.head.range": "ಉಲ್ಲೇಖ ಶ್ರೇಣಿ",
  "ocr.draft.head.remove": "ತೆಗೆದುಹಾರಿಸಿ",
  "ocr.draft.removeResult": "ಫಲಿತಾಂಶ {index} ತೆಗೆದುಹಾರಿಸಿ",
  "ocr.draft.save": "ವರದಿ ಉಳಿಸಿ",
  "ocr.draft.saveError": "ಈ ವರದಿ ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "ocr.draft.discard": "ತ್ಯಜಿಸಿ",

  // ── Family Care ──
  "family.title": "ಫ್ಯಾಮಿಲಿ ಕೇರ್",
  "family.subtitle":
    "ನಿಮ್ಮ ಕೋಡ್ ಹಂಚಿಕೊಳ್ಳಿ ಅಥವಾ ಕುಟುಂಬ ಸದಸ್ಯರನ್ನು ನಿಮ್ಮ ಆರೈಕೆ ವಲಯಕ್ಕೆ ಸೇರಿಸಿ. ಸೇರಿಸುವಿಕೆ ಇನ್ನೂ ಯಾವುದೇ ವೈದ್ಯಕೀಯ ದಾಖಲೆಗಳನ್ನು ಹಂಚುವುದಿಲ್ಲ.",
  "family.memberCode.label": "ನಿಮ್ಮ ಹಂಚುವ ಕೋಡ್",
  "family.memberCode.unavailable": "ಹಂಚುವ ಕೋಡ್ ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ — ಸ್ವಲ್ಪ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "family.copy": "ನಕಲಿಸಿ",
  "family.copied": "ನಕಲಿಸಲಾಗಿದೆ!",
  "family.copyError": "ಸ್ವಯಂಚಾಲಿತವಾಗಿ ನಕಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ — ಕೋಡ್ ಆಯ್ಕೆ ಮಾಡಿ ಕೈಯಿಂದ ನಕಲಿಸಿ.",
  "family.members.label": "ಸದಸ್ಯರು ({count})",
  "family.members.empty": "ಇನ್ನೂ ಸದಸ್ಯರು ಸೇರಿಸಲಾಗಿಲ್ಲ.",
  "family.limitNote": "3 ಜನ ಸದಸ್ಯರು — ಪ್ರೀಮಿಯಂ ಹೆಚ್ಚು ಅನುಮತಿಸುತ್ತದೆ",
  "family.linked": "{date} ರಂದು ಸೇರಿಸಲಾಗಿದೆ",
  "family.addExisting": "ಇರುವವರನ್ನು ಸೇರಿಸಿ",
  "family.codePlaceholder": "ಸದಸ್ಯರ ಕೋಡ್ ನಮೂದಿಸಿ",
  "family.linkMember": "ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿ",
  "family.linking": "ಸೇರಿಸಲಾಗುತ್ತಿದೆ…",
  "family.addNew": "ಹೊಸ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿ",
  "family.phoneLabel": "ಮೊಬೈಲ್ ಸಂಖ್ಯೆ",
  "family.sendCode": "ಕೋಡ್ ಕಳುಹಿಸಿ",
  "family.sending": "ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ…",
  "family.nameLabel": "ಹೆಸರು",
  "family.otpLabel": "ವನ್-ಟೈಮ್ ಕೋಡ್",
  "family.otpPlaceholder": "6-ಅಂಕಿಯ ಕೋಡ್",
  "family.verifyAndLink": "ದೃಢೀಕರಿಸಿ ಸೇರಿಸಿ",
  "family.verifying": "ದೃಢೀಕರಿಸಲಾಗುತ್ತಿದೆ…",
  "family.back": "ಹಿಂದೆ",
  "family.linked.status": "ಸದಸ್ಯರು ಸೇರಿಸಲಾಗಿದೆ.",
  "family.remove": "ತೆಗೆದುಹಾರಿಸಿ",
  "family.confirm.title": "ಸದಸ್ಯರನ್ನು ತೆಗೆದುಹಾರಿಸಿ",
  "family.confirm.body": "{name} ಅವರನ್ನು ನಿಮ್ಮ ಕುಟುಂಬ ಪಟ್ಟಿಯಿಂದ ತೆಗೆದುಹಾರಿಸಬೇಕೆ? ಅವರ ಸ್ವಂತ ಖಾತೆ ಮತ್ತು ದಾಖಲೆಗಳಿಗೆ ಯಾವುದೇ ಬದಲಾವಣೆ ಇಲ್ಲ.",
  "family.confirm.yes": "ಸದಸ್ಯರನ್ನು ತೆಗೆದುಹಾರಿಸಿ",
  "family.confirm.no": "ರದ್ದು ಮಾಡಿ",
  "family.error.unknownCode": "ಆ ಕೋಡ್ ಯಾರಿಗೂ ಹೊಂದುವುದಿಲ್ಲ. ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "family.error.duplicate": "ಈಗಾಗಲೇ ಸೇರಿಸಲಾಗಿದೆ — ಅಥವಾ ಅದು ನಿಮ್ಮ ಸ್ವಂತ ಕೋಡ್.",
  "family.error.limit": "ನೀವು 3 ಸದಸ್ಯರ ಮಿತಿಯನ್ನು ತಲುಪಿದ್ದೀರಿ.",
  "family.error.sendCode": "ಕೋಡ್ ಕಳುಹಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಸಂಖ್ಯೆ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "family.error.verify": "ಆ ಕೋಡ್ ದೃಢೀಕರಿಸಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "family.error.remove": "ಸದಸ್ಯರನ್ನು ತೆಗೆದುಹಾರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  "family.error.generic": "ಏನೋ ತಪ್ಪಾಗಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",

  // ── a11y ──
  "a11y.close": "ಮುಚ್ಚಿ",
  },
};

/** Dict for an explicit locale, falling back to English then the raw key. */
export function tIn(
  lang: AppLang,
  key: string,
  vars?: Record<string, string | number>,
): string {
  let out: string = DICTS[lang]?.[key] ?? EN[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      out = out.replaceAll(`{${k}}`, String(v));
    }
  }
  return out;
}

/**
 * Look up a UI string by dotted key in the current greeting language, falling
 * back to English (then to the raw key). {var} placeholders are interpolated
 * when vars are supplied. SSR-safe and storage-exception-safe. An optional
 * explicit locale overrides the persisted language (for tests/preview).
 */
export function t(
  key: string,
  vars?: Record<string, string | number>,
  locale?: AppLang,
): string {
  return tIn(locale ?? getLanguage(), key, vars);
}

/** Dictionary for a locale (for tests/tools); empty object if absent. */
export function dictFor(lang: AppLang): Record<string, string> {
  return DICTS[lang] ?? {};
}

/** Keys declared in the English fallback map (exported for the wording worker). */
export function englishKeys(): string[] {
  return Object.keys(EN);
}
