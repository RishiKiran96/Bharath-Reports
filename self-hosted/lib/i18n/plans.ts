import { getLanguage } from "../preferences/language.ts";

const en = {
  tab: "Plan & usage", title: "A little help. A small monthly plan.",
  intro: "Manual records, measurement logs and exports stay free. Plus adds room for a larger family and more report extraction.",
  current: "Your current plan", free: "Free", plus: "Bharath Plus", month: "/ month",
  priceLater: "Monthly price announced at launch", soon: "Subscriptions open after the pilot",
  usage: "Extraction attempts this month", remaining: "remaining", reset: "Allowance resets on the first day of each month (UTC). Each processing attempt counts, including retries.",
  text: "Manual text records", care: "Glucose and blood pressure logs", export: "Export your data", included: "Included",
  family: "Linked family members", scans: "Extraction attempts / month", feature: "What you get",
  loading: "Loading your plan…", error: "Could not load your plan. Your records remain available.", retry: "Try again",
  storage: "Only confirmed text records are saved. Original photos and PDFs are not stored by this app.",
  keep: "Your saved records and exports remain available if Plus ends.",
  access: "Linking family members does not give access to their health records.",
  until: "Plus access until", ended: "Your Plus period has ended. Free allowances now apply.", canceling: "Plus will not renew. Access continues until the date above.",
  familyUsage: "{used} of {limit} family links used", familyLimit: "Your current family limit is {limit}.",
} as const;
type Key = keyof typeof en;
const te: Record<Key, string> = {
  tab: "ప్లాన్ & వినియోగం", title: "కొంచెం సహాయం. తక్కువ నెలవారీ ఖర్చు.",
  intro: "స్వయంగా నమోదు చేసే రికార్డులు, కొలతల చిట్టాలు, ఎగుమతులు ఉచితం. పెద్ద కుటుంబానికి, మరిన్ని రిపోర్టుల నుంచి వివరాలు తీసుకోవడానికి Plus ఉపయోగపడుతుంది.",
  current: "మీ ప్రస్తుత ప్లాన్", free: "ఉచితం", plus: "Bharath Plus", month: "/ నెల",
  priceLater: "ప్రారంభ సమయంలో నెలవారీ ధర ప్రకటిస్తాం", soon: "పైలట్ తర్వాత సభ్యత్వాలు ప్రారంభమవుతాయి",
  usage: "ఈ నెల వివరాల సేకరణ ప్రయత్నాలు", remaining: "మిగిలినవి", reset: "ప్రతి నెల మొదటి రోజు (UTC) పరిమితి పునరుద్ధరించబడుతుంది. మళ్లీ ప్రయత్నించినవి కూడా లెక్కలోకి వస్తాయి.",
  text: "స్వయంగా నమోదు చేసే రికార్డులు", care: "గ్లూకోజ్, రక్తపోటు చిట్టాలు", export: "మీ డేటా ఎగుమతి", included: "చేర్చబడింది",
  family: "అనుసంధానించిన కుటుంబ సభ్యులు", scans: "వివరాల సేకరణ ప్రయత్నాలు / నెల", feature: "మీకు లభించేవి",
  loading: "మీ ప్లాన్ లోడ్ అవుతోంది…", error: "మీ ప్లాన్ లోడ్ కాలేదు. మీ రికార్డులు అందుబాటులోనే ఉన్నాయి.", retry: "మళ్లీ ప్రయత్నించండి",
  storage: "మీరు నిర్ధారించిన వచన రికార్డులు మాత్రమే భద్రపరుస్తాం. అసలు ఫోటోలు, PDFలను ఈ యాప్ నిల్వ చేయదు.",
  keep: "Plus ముగిసినా మీ రికార్డులు, ఎగుమతులు అందుబాటులో ఉంటాయి.",
  access: "కుటుంబ సభ్యులను అనుసంధానించడం వల్ల వారి ఆరోగ్య రికార్డుల ప్రాప్తి లభించదు.",
  until: "ఈ తేదీ వరకు Plus అందుబాటులో ఉంటుంది", ended: "మీ Plus గడువు ముగిసింది. ఇప్పుడు ఉచిత పరిమితులు వర్తిస్తాయి.", canceling: "Plus పునరుద్ధరించబడదు. పై తేదీ వరకు అందుబాటులో ఉంటుంది.",
  familyUsage: "{limit} కుటుంబ లింకుల్లో {used} ఉపయోగించారు", familyLimit: "మీ ప్రస్తుత కుటుంబ పరిమితి {limit}.",
};
const kn: Record<Key, string> = {
  tab: "ಪ್ಲಾನ್ ಮತ್ತು ಬಳಕೆ", title: "ಸ್ವಲ್ಪ ನೆರವು. ಕಡಿಮೆ ಮಾಸಿಕ ವೆಚ್ಚ.",
  intro: "ಕೈಯಾರೆ ದಾಖಲಿಸುವ ದಾಖಲೆಗಳು, ಅಳತೆಗಳ ಪಟ್ಟಿ ಮತ್ತು ರಫ್ತು ಉಚಿತ. ದೊಡ್ಡ ಕುಟುಂಬ ಮತ್ತು ಹೆಚ್ಚಿನ ವರದಿ ವಿವರಗಳ ಸಂಗ್ರಹಕ್ಕೆ Plus ನೆರವಾಗುತ್ತದೆ.",
  current: "ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಪ್ಲಾನ್", free: "ಉಚಿತ", plus: "Bharath Plus", month: "/ ತಿಂಗಳು",
  priceLater: "ಆರಂಭದ ವೇಳೆ ಮಾಸಿಕ ಬೆಲೆ ಪ್ರಕಟಿಸಲಾಗುತ್ತದೆ", soon: "ಪೈಲಟ್ ನಂತರ ಚಂದಾದಾರಿಕೆ ಆರಂಭವಾಗುತ್ತದೆ",
  usage: "ಈ ತಿಂಗಳ ವಿವರ ಸಂಗ್ರಹ ಪ್ರಯತ್ನಗಳು", remaining: "ಉಳಿದಿವೆ", reset: "ಪ್ರತಿ ತಿಂಗಳ ಮೊದಲ ದಿನ (UTC) ಮಿತಿ ಮರುಹೊಂದಿಸಲಾಗುತ್ತದೆ. ಮರುಪ್ರಯತ್ನಗಳೂ ಲೆಕ್ಕಕ್ಕೆ ಸೇರುತ್ತವೆ.",
  text: "ಕೈಯಾರೆ ದಾಖಲಿಸುವ ದಾಖಲೆಗಳು", care: "ಗ್ಲೂಕೋಸ್ ಮತ್ತು ರಕ್ತದೊತ್ತಡ ಪಟ್ಟಿ", export: "ನಿಮ್ಮ ಡೇಟಾ ರಫ್ತು", included: "ಒಳಗೊಂಡಿದೆ",
  family: "ಲಿಂಕ್ ಮಾಡಿದ ಕುಟುಂಬ ಸದಸ್ಯರು", scans: "ವಿವರ ಸಂಗ್ರಹ ಪ್ರಯತ್ನಗಳು / ತಿಂಗಳು", feature: "ನಿಮಗೆ ಸಿಗುವುದು",
  loading: "ನಿಮ್ಮ ಪ್ಲಾನ್ ಲೋಡ್ ಆಗುತ್ತಿದೆ…", error: "ನಿಮ್ಮ ಪ್ಲಾನ್ ಲೋಡ್ ಆಗಲಿಲ್ಲ. ನಿಮ್ಮ ದಾಖಲೆಗಳು ಲಭ್ಯವಿವೆ.", retry: "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
  storage: "ನೀವು ದೃಢೀಕರಿಸಿದ ಪಠ್ಯ ದಾಖಲೆಗಳನ್ನು ಮಾತ್ರ ಉಳಿಸುತ್ತೇವೆ. ಮೂಲ ಫೋಟೋಗಳು ಮತ್ತು PDFಗಳನ್ನು ಈ ಆ್ಯಪ್ ಸಂಗ್ರಹಿಸುವುದಿಲ್ಲ.",
  keep: "Plus ಮುಗಿದರೂ ನಿಮ್ಮ ದಾಖಲೆಗಳು ಮತ್ತು ರಫ್ತು ಲಭ್ಯವಿರುತ್ತವೆ.",
  access: "ಕುಟುಂಬ ಸದಸ್ಯರನ್ನು ಲಿಂಕ್ ಮಾಡುವುದರಿಂದ ಅವರ ಆರೋಗ್ಯ ದಾಖಲೆಗಳಿಗೆ ಪ್ರವೇಶ ಸಿಗುವುದಿಲ್ಲ.",
  until: "ಈ ದಿನಾಂಕದವರೆಗೆ Plus ಲಭ್ಯ", ended: "ನಿಮ್ಮ Plus ಅವಧಿ ಮುಗಿದಿದೆ. ಈಗ ಉಚಿತ ಮಿತಿಗಳು ಅನ್ವಯಿಸುತ್ತವೆ.", canceling: "Plus ನವೀಕರಿಸುವುದಿಲ್ಲ. ಮೇಲಿನ ದಿನಾಂಕದವರೆಗೆ ಪ್ರವೇಶ ಮುಂದುವರಿಯುತ್ತದೆ.",
  familyUsage: "{limit} ಕುಟುಂಬ ಲಿಂಕ್‌ಗಳಲ್ಲಿ {used} ಬಳಸಲಾಗಿದೆ", familyLimit: "ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಕುಟುಂಬ ಮಿತಿ {limit}.",
};
export function planText(key: Key, vars: Record<string, string | number> = {}) {
  let value: string = ({ en, te, kn })[getLanguage()][key];
  for (const [name, replacement] of Object.entries(vars)) value = value.replaceAll(`{${name}}`, String(replacement));
  return value;
}
