// Versioned consent texts shown during onboarding and guardian flows.
//
// STATUS: DRAFT — these texts are pre-launch placeholders. LEG1 requires
// counsel review of the exact wording in EN/TE/KN before real data (Gate B).
// The version string is recorded verbatim with the user's consent row, so the
// text shown at acceptance time is always recoverable evidence.
import type { ConsentType, Language } from "@/lib/domain/types";

export interface ConsentTextRecord {
  consent_type: ConsentType;
  version: string;
  language: Language;
  title: string;
  body: string;
}

export const ACCOUNT_CONSENT_TEXT: Record<Language, ConsentTextRecord> = {
  en: {
    consent_type: "account",
    version: "account-2026.08-draft-1",
    language: "en",
    title: "Create your Bharath Reports account",
    body:
      "I understand that Bharath Reports is a private record-keeping service, not a government service or a medical advisor. " +
      "I agree to create an account using my mobile number for login. I am 18 years or older. " +
      "My records stay under my control: I can view, correct, export and delete them, and I can withdraw this consent at any time in Settings. " +
      "I have read the privacy notice.",
  },
  te: {
    consent_type: "account",
    version: "account-2026.08-draft-1",
    language: "te",
    title: "మీ భారత్ రిపోర్ట్స్ ఖాతాను సృష్టించండి",
    body:
      "భారత్ రిపోర్ట్స్ ఒక ప్రైవేట్ రికార్డుల సేవ అని, ఇది ప్రభుత్వ సేవ లేదా వైద్య సలహాదారు కాదని నేను అర్థం చేసుకున్నాను. " +
      "నా మొబైల్ నంబరుతో లాగిన్ చేసే ఖాతాను సృష్టించడానికి నేను అంగీకరిస్తున్నాను. నా వయస్సు 18 లేదా అంతకంటే ఎక్కువ. " +
      "నా రికార్డులు నా నియంత్రణలో ఉంటాయి: నేను వాటిని చూడవచ్చు, సరిదిద్దవచ్చు, ఎగుమతి చేయవచ్చు, తొలగించవచ్చు మరియు ఈ సమ్మతిని సెట్టింగ్స్‌లో ఎప్పుడైనా ఉపసంహరించుకోవచ్చు. " +
      "నేను గోప్యతా నోటీసు చదివాను.",
  },
  kn: {
    consent_type: "account",
    version: "account-2026.08-draft-1",
    language: "kn",
    title: "ನಿಮ್ಮ ಭಾರತ್ ರಿಪೋರ್ಟ್ಸ್ ಖಾತೆ ರಚಿಸಿ",
    body:
      "ಭಾರತ್ ರಿಪೋರ್ಟ್ಸ್ ಖಾಸಗಿ ದಾಖಲೆ ಸೇವೆಯಾಗಿದ್ದು, ಸರ್ಕಾರಿ ಸೇವೆ ಅಥವಾ ವೈದ್ಯಕೀಯ ಸಲಹೆಗಾರ ಅಲ್ಲ ಎಂದು ನಾನು ಅರ್ಥಮಾಡಿಕೊಂಡಿದ್ದೇನೆ. " +
      "ನನ್ನ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯೊಂದಿಗೆ ಲಾಗಿನ್ ಮಾಡುವ ಖಾತೆಯನ್ನು ರಚಿಸಲು ನಾನು ಒಪ್ಪುತ್ತೇನೆ. ನನ್ನ ವಯಸ್ಸು 18 ಅಥವಾ ಅದಕ್ಕಿಂತ ಹೆಚ್ಚು. " +
      "ನನ್ನ ದಾಖಲೆಗಳು ನನ್ನ ನಿಯಂತ್ರಣದಲ್ಲಿರುತ್ತವೆ: ನಾನು ಅವುಗಳನ್ನು ನೋಡಬಹುದು, ಸರಿಪಡಿಸಬಹುದು, ರಫ್ತು ಮಾಡಬಹುದು, ಅಳಿಸಬಹುದು ಮತ್ತು ಈ ಒಪ್ಪಿಗೆಯನ್ನು ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಯಾವಾಗ ಬೇಕಾದರೂ ಹಿಂಪಡೆಯಬಹುದು. " +
      "ನಾನು ಗೌಪ್ಯತಾ ಸೂಚನೆ ಓದಿದ್ದೇನೆ.",
  },
};

export const STORAGE_CONSENT_TEXT: Record<Language, ConsentTextRecord> = {
  en: {
    consent_type: "health_record_storage",
    version: "storage-2026.08-draft-1",
    language: "en",
    title: "Store my family's health records",
    body:
      "I agree that Bharath Reports stores the health records I enter for myself and the family members I manage. " +
      "These records are stored in India and protected so that only people I authorise can see them. " +
      "The records are for my own organisation and are not verified medical advice. " +
      "I can export or delete them, and withdraw this consent, at any time in Settings.",
  },
  te: {
    consent_type: "health_record_storage",
    version: "storage-2026.08-draft-1",
    language: "te",
    title: "నా కుటుంబ ఆరోగ్య రికార్డులను నిల్వ చేయండి",
    body:
      "నేను మరియు నేను నిర్వహించే కుటుంబ సభ్యుల కోసం నేను నమోదు చేసే ఆరోగ్య రికార్డులను భారత్ రిపోర్ట్స్ నిల్వ చేయడానికి నేను అంగీకరిస్తున్నాను. " +
      "ఈ రికార్డులు భారతదేశంలో నిల్వ చేయబడతాయి మరియు నేను అనుమతించిన వారు మాత్రమే చూడగలిగేలా రక్షించబడతాయి. " +
      "ఈ రికార్డులు నా స్వంత నిర్వహణ కోసం మాత్రమే; ఇవి ధృవీకరించిన వైద్య సలహా కాదు. " +
      "నేను వాటిని ఎగుమతి చేయవచ్చు లేదా తొలగించవచ్చు మరియు ఈ సమ్మతిని సెట్టింగ్స్‌లో ఎప్పుడైనా ఉపసంహరించుకోవచ్చు.",
  },
  kn: {
    consent_type: "health_record_storage",
    version: "storage-2026.08-draft-1",
    language: "kn",
    title: "ನನ್ನ ಕುಟುಂಬದ ಆರೋಗ್ಯ ದಾಖಲೆಗಳನ್ನು ಸಂಗ್ರಹಿಸಿ",
    body:
      "ನಾನು ಮತ್ತು ನಾನು ನಿರ್ವಹಿಸುವ ಕುಟುಂಬ ಸದಸ್ಯರಿಗಾಗಿ ನಾನು ನಮೂದಿಸುವ ಆರೋಗ್ಯ ದಾಖಲೆಗಳನ್ನು ಭಾರತ್ ರಿಪೋರ್ಟ್ಸ್ ಸಂಗ್ರಹಿಸಲು ನಾನು ಒಪ್ಪುತ್ತೇನೆ. " +
      "ಈ ದಾಖಲೆಗಳನ್ನು ಭಾರತದಲ್ಲಿ ಸಂಗ್ರಹಿಸಲಾಗುತ್ತದೆ ಮತ್ತು ನಾನು ಅನುಮತಿಸಿದವರು ಮಾತ್ರ ನೋಡಬಹುದಾದಂತೆ ರಕ್ಷಿಸಲಾಗುತ್ತದೆ. " +
      "ಈ ದಾಖಲೆಗಳು ನನ್ನ ಸ್ವಂತ ವ್ಯವಸ್ಥೆಗಾಗಿ ಮಾತ್ರ; ಅವು ಪರಿಶೀಲಿಸಿದ ವೈದ್ಯಕೀಯ ಸಲಹೆ ಅಲ್ಲ. " +
      "ನಾನು ಅವುಗಳನ್ನು ರಫ್ತು ಮಾಡಬಹುದು ಅಥವಾ ಅಳಿಸಬಹುದು ಮತ್ತು ಈ ಒಪ್ಪಿಗೆಯನ್ನು ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಯಾವಾಗ ಬೇಕಾದರೂ ಹಿಂಪಡೆಯಬಹುದು.",
  },
};

export const GUARDIAN_CONSENT_TEXT: Record<Language, ConsentTextRecord> = {
  en: {
    consent_type: "guardian_declaration",
    version: "guardian-2026.08-draft-1",
    language: "en",
    title: "Guardian declaration",
    body:
      "I confirm that I am the parent or legal guardian of this child and that I am authorised to manage this child's health records. " +
      "I understand this declaration is recorded with the child's profile and can be reviewed in the child's profile settings.",
  },
  te: {
    consent_type: "guardian_declaration",
    version: "guardian-2026.08-draft-1",
    language: "te",
    title: "సంరక్షకుని ప్రకటన",
    body:
      "నేను ఈ పిల్లల తల్లిదండ్రులను లేదా చట్టబద్ధమైన సంరక్షకుడిని అని మరియు ఈ పిల్లల ఆరోగ్య రికార్డులను నిర్వహించడానికి నాకు అధికారం ఉందని నేను ధృవీకరిస్తున్నాను. " +
      "ఈ ప్రకటన పిల్లల ప్రొఫైల్‌తో నమోదు చేయబడుతుందని మరియు పిల్లల ప్రొఫైల్ సెట్టింగ్స్‌లో సమీక్షించవచ్చని నేను అర్థం చేసుకున్నాను.",
  },
  kn: {
    consent_type: "guardian_declaration",
    version: "guardian-2026.08-draft-1",
    language: "kn",
    title: "ಪೋಷಕರ ಘೋಷಣೆ",
    body:
      "ನಾನು ಈ ಮಗುವಿನ ಪೋಷಕ ಅಥವಾ ಕಾನೂನುಬದ್ಧ ಪೋಷಕನಾಗಿದ್ದೇನೆ ಮತ್ತು ಈ ಮಗುವಿನ ಆರೋಗ್ಯ ದಾಖಲೆಗಳನ್ನು ನಿರ್ವಹಿಸಲು ನನಗೆ ಅಧಿಕಾರವಿದೆ ಎಂದು ನಾನು ದೃಢೀಕರಿಸುತ್ತೇನೆ. " +
      "ಈ ಘೋಷಣೆಯನ್ನು ಮಗುವಿನ ಪ್ರೊಫೈಲ್‌ನೊಂದಿಗೆ ದಾಖಲಿಸಲಾಗುತ್ತದೆ ಮತ್ತು ಮಗುವಿನ ಪ್ರೊಫೈಲ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಪರಿಶೀಲಿಸಬಹುದು ಎಂದು ನಾನು ಅರ್ಥಮಾಡಿಕೊಂಡಿದ್ದೇನೆ.",
  },
};

export function getConsentText(type: ConsentType, language: Language): ConsentTextRecord {
  switch (type) {
    case "account":
      return ACCOUNT_CONSENT_TEXT[language];
    case "health_record_storage":
      return STORAGE_CONSENT_TEXT[language];
    case "guardian_declaration":
      return GUARDIAN_CONSENT_TEXT[language];
  }
}

export const CONSENT_WITHDRAWAL_TEXT: Record<Language, string> = {
  en: "I withdraw my consent previously given to Bharath Reports.",
  te: "భారత్ రిపోర్ట్స్‌కు నేను ఇంతకుముందు ఇచ్చిన సమ్మతిని ఉపసంహరించుకుంటున్నాను.",
  kn: "ಭಾರತ್ ರಿಪೋರ್ಟ್ಸ್‌ಗೆ ನಾನು ಹಿಂದೆ ನೀಡಿದ ಒಪ್ಪಿಗೆಯನ್ನು ಹಿಂಪಡೆಯುತ್ತೇನೆ.",
};
