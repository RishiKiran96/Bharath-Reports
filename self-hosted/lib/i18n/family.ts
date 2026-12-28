// Dedicated trilingual strings for bounded Family Care managed profiles (F9).
// Kept separate from lib/i18n/strings.ts (do not edit shared strings).
// Same fallback rules as care.ts: lang → English → key, with {var} interpolation.

import { getLanguage, type AppLang } from "../preferences/language.ts";

const EN: Record<string, string> = {
  "family.managed.title": "Family members you manage",
  "family.managed.sub": "Add a family member with just a name and relationship.",
  "family.add.open": "Add family member",
  "family.add.title": "Add family member",
  "family.form.name": "Full name",
  "family.form.nameRequired": "Enter a name.",
  "family.form.relationship": "Relationship",
  "family.form.relationshipRequired": "Choose a relationship.",
  "family.form.dob": "Date of birth (optional)",
  "family.form.phone": "Phone number (optional)",
  "family.form.phoneHelp": "You can add a family member without a phone number.",
  "family.form.phoneNote": "Phone is for contact only. No OTP or account is required.",
  "family.form.consent": "I have permission to manage health records for this person.",
  "family.form.consentRequired": "Please confirm you have permission.",
  "family.form.save": "Save family member",
  "family.form.saving": "Saving…",
  "family.form.cancel": "Cancel",
  "family.form.saved": "Family member added.",
  "family.form.error": "Couldn't add the family member. Try again.",
  "family.form.phoneInvalid": "Enter a valid 10-digit mobile number.",
  "family.form.dobInvalid": "Check the date of birth.",
  "family.managed.empty": "No family members added yet.",
  "family.managed.viewReports": "View reports",
  "family.managed.count": "{used} of {limit} family places used",
  "family.link.toggle": "Link an existing account (optional)",
  "family.link.note": "Linking an account does not share health records.",
  "family.synthetic": "Demo build: please use synthetic example data only.",
  "family.rel.self": "Self",
  "family.rel.mother": "Mother",
  "family.rel.father": "Father",
  "family.rel.spouse": "Spouse",
  "family.rel.son": "Son",
  "family.rel.daughter": "Daughter",
  "family.rel.brother": "Brother",
  "family.rel.sister": "Sister",
  "family.rel.grandparent": "Grandparent",
  "family.rel.other": "Other",
};

const TE: Record<string, string> = {
  "family.managed.title": "మీరు నిర్వహించే కుటుంబ సభ్యులు",
  "family.managed.sub": "పేరు, బంధుత్వంతో కుటుంబ సభ్యుడిని చేర్చండి.",
  "family.add.open": "కుటుంబ సభ్యుడిని చేర్చు",
  "family.add.title": "కుటుంబ సభ్యుడిని చేర్చు",
  "family.form.name": "పూర్తి పేరు",
  "family.form.nameRequired": "పేరు నమోదు చేయండి.",
  "family.form.relationship": "బంధుత్వం",
  "family.form.relationshipRequired": "బంధుత్వాన్ని ఎంచుకోండి.",
  "family.form.dob": "పుట్టిన తేదీ (ఐచ్ఛికం)",
  "family.form.phone": "ఫోన్ నంబర్ (ఐచ్ఛికం)",
  "family.form.phoneHelp": "ఫోన్ నంబర్ లేకుండానే కుటుంబ సభ్యుడిని చేర్చవచ్చు.",
  "family.form.phoneNote": "ఫోన్ సంప్రదింపు కోసం మాత్రమే. OTP లేదా అకౌంట్ అవసరం లేదు.",
  "family.form.consent": "ఈ వ్యక్తి రికార్డులను నిర్వహించడానికి నాకు అనుమతి ఉంది.",
  "family.form.consentRequired": "మీకు అనుమతి ఉందని నిర్ధారించండి.",
  "family.form.save": "కుటుంబ సభ్యుడిని సేవ్ చేయి",
  "family.form.saving": "సేవ్ చేస్తోంది…",
  "family.form.cancel": "రద్దు చేయి",
  "family.form.saved": "కుటుంబ సభ్యుడు చేర్చబడ్డారు.",
  "family.form.error": "కుటుంబ సభ్యుడిని చేర్చలేకపోయాం. మళ్లీ ప్రయత్నించండి.",
  "family.form.phoneInvalid": "సరైన 10-అంకెల మొబైల్ నంబర్ నమోదు చేయండి.",
  "family.form.dobInvalid": "పుట్టిన తేదీని తనిఖీ చేయండి.",
  "family.managed.empty": "ఇంకా కుటుంబ సభ్యులు చేర్చబడలేదు.",
  "family.managed.viewReports": "రిపోర్టులు చూడు",
  "family.managed.count": "{limit} కుటుంబ స్థానాల్లో {used} ఉపయోగించారు",
  "family.link.toggle": "ఉన్న అకౌంట్‌ను లింక్ చేయి (ఐచ్ఛికం)",
  "family.link.note": "అకౌంట్‌ను లింక్ చేయడం వల్ల ఆరోగ్య రికార్డులు పంచుకోబడవు.",
  "family.synthetic": "డెమో వెర్షన్: దయచేసి ఉదాహరణ డేటా మాత్రమే వాడండి.",
  "family.rel.self": "స్వయం",
  "family.rel.mother": "తల్లి",
  "family.rel.father": "తండ్రి",
  "family.rel.spouse": "జీవిత భాగస్వామి",
  "family.rel.son": "కుమారుడు",
  "family.rel.daughter": "కుమార్తె",
  "family.rel.brother": "సోదరుడు",
  "family.rel.sister": "సోదరి",
  "family.rel.grandparent": "తాత/అమ్మమ్మ",
  "family.rel.other": "ఇతర",
};

const KN: Record<string, string> = {
  "family.managed.title": "ನೀವು ನಿರ್ವಹಿಸುವ ಕುಟುಂಬ ಸದಸ್ಯರು",
  "family.managed.sub": "ಹೆಸರು ಮತ್ತು ಸಂಬಂಧದೊಂದಿಗೆ ಕುಟುಂಬ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿ.",
  "family.add.open": "ಕುಟುಂಬ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿ",
  "family.add.title": "ಕುಟುಂಬ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿ",
  "family.form.name": "ಪೂರ್ಣ ಹೆಸರು",
  "family.form.nameRequired": "ಹೆಸರನ್ನು ನಮೂದಿಸಿ.",
  "family.form.relationship": "ಸಂಬಂಧ",
  "family.form.relationshipRequired": "ಸಂಬಂಧವನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
  "family.form.dob": "ಹುಟ್ಟಿದ ದಿನಾಂಕ (ಐಚ್ಛಿಕ)",
  "family.form.phone": "ಫೋನ್ ಸಂಖ್ಯೆ (ಐಚ್ಛಿಕ)",
  "family.form.phoneHelp": "ಫೋನ್ ಸಂಖ್ಯೆ ಇಲ್ಲದೆಯೇ ಕುಟುಂಬ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಬಹುದು.",
  "family.form.phoneNote": "ಫೋನ್ ಸಂಪರ್ಕಕ್ಕೆ ಮಾತ್ರ. OTP ಅಥವಾ ಖಾತೆ ಅಗತ್ಯವಿಲ್ಲ.",
  "family.form.consent": "ಈ ವ್ಯಕ್ತಿಯ ದಾಖಲೆಗಳನ್ನು ನಿರ್ವಹಿಸಲು ನನಗೆ ಅನುಮತಿ ಇದೆ.",
  "family.form.consentRequired": "ನಿಮಗೆ ಅನುಮತಿ ಇದೆ ಎಂದು ದೃಢೀಕರಿಸಿ.",
  "family.form.save": "ಕುಟುಂಬ ಸದಸ್ಯರನ್ನು ಉಳಿಸಿ",
  "family.form.saving": "ಉಳಿಸಲಾಗುತ್ತಿದೆ…",
  "family.form.cancel": "ರದ್ದುಮಾಡಿ",
  "family.form.saved": "ಕುಟುಂಬ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಲಾಗಿದೆ.",
  "family.form.error": "ಕುಟುಂಬ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಲಾಗಲಿಲ್ಲ. ಪುನಃ ಪ್ರಯತ್ನಿಸಿ.",
  "family.form.phoneInvalid": "ಸರಿಯಾದ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.",
  "family.form.dobInvalid": "ಹುಟ್ಟಿದ ದಿನಾಂಕವನ್ನು ಪರಿಶೀಲಿಸಿ.",
  "family.managed.empty": "ಇನ್ನೂ ಯಾವುದೇ ಕುಟುಂಬ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿಲ್ಲ.",
  "family.managed.viewReports": "ವರದಿಗಳನ್ನು ನೋಡಿ",
  "family.managed.count": "{limit} ಕುಟುಂಬ ಸ್ಥಳಗಳಲ್ಲಿ {used} ಬಳಸಲಾಗಿದೆ",
  "family.link.toggle": "ಅಸ್ತಿತ್ವದಲ್ಲಿರುವ ಖಾತೆಯನ್ನು ಲಿಂಕ್ ಮಾಡಿ (ಐಚ್ಛಿಕ)",
  "family.link.note": "ಖಾತೆಯನ್ನು ಲಿಂಕ್ ಮಾಡುವುದರಿಂದ ಆರೋಗ್ಯ ದಾಖಲೆಗಳು ಹಂಚಿಕೆಯಾಗುವುದಿಲ್ಲ.",
  "family.synthetic": "ಡೆಮೊ ಆವೃತ್ತಿ: ದಯವಿಟ್ಟು ಉದಾಹರಣಾ ಡೇಟಾ ಮಾತ್ರ ಬಳಸಿ.",
  "family.rel.self": "ಸ್ವಯಂ",
  "family.rel.mother": "ತಾಯಿ",
  "family.rel.father": "ತಂದೆ",
  "family.rel.spouse": "ಸಂಗಾತಿ",
  "family.rel.son": "ಮಗ",
  "family.rel.daughter": "ಮಗಳು",
  "family.rel.brother": "ಸಹೋದರ",
  "family.rel.sister": "ಸಹೋದರಿ",
  "family.rel.grandparent": "ಅಜ್ಜ/ಅಜ್ಜಿ",
  "family.rel.other": "ಇತರೆ",
};

const DICTS: Partial<Record<AppLang, Record<string, string>>> = { en: EN, te: TE, kn: KN };

/** Same fallback rules as careT(): lang → English → key, with {var} interpolation. */
export function familyT(key: string, vars?: Record<string, string | number>): string {
  let out: string = DICTS[getLanguage()]?.[key] ?? EN[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      out = out.replaceAll(`{${k}}`, String(v));
    }
  }
  return out;
}
