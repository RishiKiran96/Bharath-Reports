(function () {
  "use strict";

  var I18N = {
    en: {
      title: "Bharath Reports — personal health records for Indian families",
      meta: "Bharath Reports keeps lab values, prescriptions, allergies and notes in one calm, organised place — by date and by person.",
      "lang-label": "Language",
      "top-line": "Personal health records · India",
      "tag-prototype": "Prototype",
      "nav-what": "What it does",
      "nav-family": "For your family",
      "nav-begin": "How to begin",
      "nav-privacy": "Privacy",
      "nav-signin": "Sign in",
      "hero-h": "Every report.<br />One clear story.",
      lede: "Bharath Reports gives you and your family a calm, organised home for health records — ready whenever you need them, on the phone you already carry.",
      lede2: "Most records live scattered: a lab slip in a drawer, a prescription in a chat, a value remembered but never written down. We bring the details that matter into one quiet place.",
      "cta-create": "Create your account",
      "cta-how": "See how it works",
      "rec-kicker": "My health card",
      "rec-name": "Rishi Kiran",
      "rec-meta": "Male · 29 years · O+",
      "rec-allergy": "Allergy",
      "rec-penicillin": "Penicillin",
      "rec-lastupdated": "Last updated",
      "rec-18aug": "18 Aug",
      "rec-meds": "Active medicines",
      "rec-2": "2",
      "rec-reports": "Recent reports",
      "rec-7": "7",
      "rec-profiles": "Family profiles",
      "rec-3": "3",
      "rec-latest": "Latest report",
      "rec-cbc": "Complete blood count",
      "rec-added": "Added 12 August",
      caption: "Fig. 1 — An example record",
      "s1-h": "What it does",
      "s1-p": "Bharath Reports files your health details the way a careful clerk would — by date and by person — so nothing has to be remembered or hunted down.",
      "s1-dt1": "Reports that stay sorted",
      "s1-dd1": "Lab values, prescriptions and notes arranged by date and by person, without searching through old chats.",
      "s1-dt2": "One place for your family",
      "s1-dd2": "Separate profiles for parents, children and the people you care for, all under one simple account.",
      "s1-dt3": "Your summary at a glance",
      "s1-dd3": "Allergies, medicines, conditions and recent results together, when you need them most.",
      "s2-h": "For your family",
      "s2-p": "Each person gets their own record. You get the overview — close enough to find the right record at the right moment, separate enough that everyone\u2019s details stay their own.",
      "s2-li1": "Separate profile for every family member",
      "s2-li2": "Important allergies and medicines kept up front",
      "s2-li3": "Access verified with your mobile number",
      "s3-h": "How to begin",
      "s3-step1-h": "Create your account",
      "s3-step1-p": "Sign in securely with your mobile number.",
      "s3-step2-h": "Add a family profile",
      "s3-step2-p": "Start with yourself, then add anyone you care for.",
      "s3-step3-h": "Build your health history",
      "s3-step3-p": "Type in report values and important medical notes.",
      "s4-h": "Privacy",
      "s4-p": "Your family\u2019s health story belongs together, but it stays protected. Each person\u2019s details sit in their own profile, and nothing can be viewed until it is verified against your mobile number.",
      "closing-h": "Your records are worth remembering.",
      "closing-p": "Simple to begin. Easy to keep. Made for everyone you care about.",
      "closing-cta": "Start your health story",
      "foot-brand": "Bharath Reports — personal health records for Indian families.",
      "foot-line1": "Organises your records. Does not provide medical advice.",
      "foot-line2": "Prototype: OTP delivery, account creation and record storage are not yet live.",
      "foot-copy": "© 2026 Bharath Reports"
    },

    te: {
      title: "Bharath Reports — కుటుంబం కోసం వ్యక్తిగత ఆరోగ్య రికార్డులు",
      meta: "ల్యాబ్ విలువలు, మందులు, అలర్జీలు, నోట్స్ — అన్నీ ఒకే చోట, తేదీవారీగా, వ్యక్తుల వారీగా.",
      "lang-label": "భాష",
      "top-line": "వ్యక్తిగత ఆరోగ్య రికార్డులు · భారతదేశం",
      "tag-prototype": "నమూనా",
      "nav-what": "ఇది ఏం చేస్తుంది",
      "nav-family": "మీ కుటుంబం కోసం",
      "nav-begin": "ఎలా మొదలుపెట్టాలి",
      "nav-privacy": "గోప్యత",
      "nav-signin": "సైన్ ఇన్",
      "hero-h": "ప్రతి రిపోర్టు.<br />ఒక స్పష్టమైన చరిత్ర.",
      lede: "Bharath Reports మీకు, మీ కుటుంబానికి ఆరోగ్య రికార్డుల కోసం ఒక ప్రశాంతమైన, చక్కగా అమర్చిన స్థలాన్ని ఇస్తుంది — మీకు అవసరమైనప్పుడల్లా, మీ చేతిలో ఉన్న ఫోన్లోనే.",
      lede2: "చాలా రికార్డులు చెదురుమదురుగా ఉంటాయి: డ్రాయర్లో ల్యాబ్ కాగితం, చాట్లో ప్రిస్క్రిప్షన్, గుర్తుండి రాయని విలువ. ముఖ్యమైన వివరాలన్నీ మేం ఒకే ప్రశాంతమైన చోటికి తీసుకొస్తాం.",
      "cta-create": "మీ ఖాతా తెరవండి",
      "cta-how": "ఇది ఎలా పనిచేస్తుందో చూడండి",
      "rec-kicker": "నా ఆరోగ్య కార్డు",
      "rec-name": "రిషి కిరణ్",
      "rec-meta": "పురుషుడు · 29 సంవత్సరాలు · O+",
      "rec-allergy": "అలర్జీ",
      "rec-penicillin": "పెన్సిలిన్",
      "rec-lastupdated": "చివరిగా నవీకరించింది",
      "rec-18aug": "18 ఆగస్టు",
      "rec-meds": "ప్రస్తుత మందులు",
      "rec-2": "2",
      "rec-reports": "ఇటీవలి రిపోర్టులు",
      "rec-7": "7",
      "rec-profiles": "కుటుంబ ప్రొఫైల్స్",
      "rec-3": "3",
      "rec-latest": "తాజా రిపోర్టు",
      "rec-cbc": "పూర్తి రక్త పరీక్ష",
      "rec-added": "12 ఆగస్టు జోడించారు",
      caption: "Fig. 1 — ఉదాహరణ రికార్డు",
      "s1-h": "ఇది ఏం చేస్తుంది",
      "s1-p": "Bharath Reports మీ ఆరోగ్య వివరాలను జాగ్రత్తగా — తేదీవారీగా, వ్యక్తుల వారీగా — పెడుతుంది. గుర్తుపెట్టుకోవాల్సిన పనిగానీ, వెతుక్కునే పనిగానీ ఉండదు.",
      "s1-dt1": "రిపోర్టులు చక్కగా అమర్చి ఉంటాయి",
      "s1-dd1": "ల్యాబ్ విలువలు, ప్రిస్క్రిప్షన్లు, నోట్స్ — తేదీవారీగా, వ్యక్తుల వారీగా. పాత చాట్లలో వెతకాల్సిన అవసరం లేదు.",
      "s1-dt2": "మీ కుటుంబానికి ఒకే చోటు",
      "s1-dd2": "తల్లిదండ్రులు, పిల్లలు, మీరు చూసుకునే వారి కోసం వేర్వేరు ప్రొఫైల్స్ — అంతా ఒకే ఖాతాలో.",
      "s1-dt3": "మీ వివరాలు ఒక్క చూపులో",
      "s1-dd3": "అలర్జీలు, మందులు, పరిస్థితులు, ఇటీవలి ఫలితాలు — అవసరమైనప్పుడు అన్నీ ఒకే చోట.",
      "s2-h": "మీ కుటుంబం కోసం",
      "s2-p": "ప్రతి వ్యక్తికీ వారి సొంత రికార్డు ఉంటుంది. మీకు మొత్తం కనిపిస్తుంది — సరైన రికార్డును సరైన సమయంలో కనుగొనేంత దగ్గరగా, ప్రతి ఒక్కరి వివరాలు వారికే ఉండేంత వేరుగా.",
      "s2-li1": "ప్రతి కుటుంబ సభ్యుడికీ వేర్వేరు ప్రొఫైల్",
      "s2-li2": "ముఖ్యమైన అలర్జీలు, మందులు ముందే కనిపిస్తాయి",
      "s2-li3": "మీ మొబైల్ నంబర్తో యాక్సెస్ నిర్ధారణ",
      "s3-h": "ఎలా మొదలుపెట్టాలి",
      "s3-step1-h": "మీ ఖాతా తెరవండి",
      "s3-step1-p": "మీ మొబైల్ నంబర్తో సురక్షితంగా సైన్ ఇన్ అవ్వండి.",
      "s3-step2-h": "కుటుంబ ప్రొఫైల్ జోడించండి",
      "s3-step2-p": "మీతో మొదలుపెట్టి, మీరు చూసుకునే వారిని జోడించండి.",
      "s3-step3-h": "మీ ఆరోగ్య చరిత్ర నింపండి",
      "s3-step3-p": "రిపోర్టు విలువలు, ముఖ్యమైన వైద్య నోట్స్ టైప్ చేయండి.",
      "s4-h": "గోప్యత",
      "s4-p": "మీ కుటుంబ ఆరోగ్య కథ కలిసి ఉంటుంది, కానీ రక్షణగా ఉంటుంది. ప్రతి వ్యక్తి వివరాలు వారి సొంత ప్రొఫైల్లో ఉంటాయి. మీ మొబైల్ నంబర్తో నిర్ధారించిన తర్వాతే ఏదైనా చూడగలరు.",
      "closing-h": "మీ రికార్డులు గుర్తుంచుకోవడానికి విలువైనవి.",
      "closing-p": "మొదలుపెట్టడం సులభం. కొనసాగించడం తేలిక. మీరు చూసుకునే ప్రతి ఒక్కరి కోసం.",
      "closing-cta": "మీ ఆరోగ్య కథ మొదలుపెట్టండి",
      "foot-brand": "Bharath Reports — భారతీయ కుటుంబాల కోసం వ్యక్తిగత ఆరోగ్య రికార్డులు.",
      "foot-line1": "మీ రికార్డులను చక్కగా అమరుస్తుంది. వైద్య సలహా ఇవ్వదు.",
      "foot-line2": "నమూనా: OTP పంపడం, ఖాతా తెరవడం, రికార్డు నిల్వ ఇంకా అందుబాటులో లేవు.",
      "foot-copy": "© 2026 Bharath Reports"
    },

    kn: {
      title: "Bharath Reports — ಕುಟುಂಬಕ್ಕೆ ವೈಯಕ್ತಿಕ ಆರೋಗ್ಯ ದಾಖಲೆಗಳು",
      meta: "ಲ್ಯಾಬ್ ಮೌಲ್ಯಗಳು, ಔಷಧಗಳು, ಅಲರ್ಜಿಗಳು, ಟಿಪ್ಪಣಿಗಳು — ಎಲ್ಲವೂ ಒಂದೇ ಕಡೆ, ದಿನಾಂಕ ಮತ್ತು ವ್ಯಕ್ತಿಯ ಪ್ರಕಾರ.",
      "lang-label": "ಭಾಷೆ",
      "top-line": "ವೈಯಕ್ತಿಕ ಆರೋಗ್ಯ ದಾಖಲೆಗಳು · ಭಾರತ",
      "tag-prototype": "ಮಾದರಿ",
      "nav-what": "ಇದು ಏನು ಮಾಡುತ್ತದೆ",
      "nav-family": "ನಿಮ್ಮ ಕುಟುಂಬಕ್ಕೆ",
      "nav-begin": "ಹೇಗೆ ಪ್ರಾರಂಭಿಸುವುದು",
      "nav-privacy": "ಗೌಪ್ಯತೆ",
      "nav-signin": "ಸೈನ್ ಇನ್",
      "hero-h": "ಪ್ರತಿ ವರದಿ.<br />ಒಂದು ಸ್ಪಷ್ಟ ಇತಿಹಾಸ.",
      lede: "Bharath Reports ನಿಮಗೆ ಮತ್ತು ನಿಮ್ಮ ಕುಟುಂಬಕ್ಕೆ ಆರೋಗ್ಯ ದಾಖಲೆಗಳಿಗೆ ಶಾಂತವಾದ, ವ್ಯವಸ್ಥಿತವಾದ ಸ್ಥಳವನ್ನು ನೀಡುತ್ತದೆ — ನಿಮಗೆ ಬೇಕಾದಾಗಲೆಲ್ಲಾ, ನಿಮ್ಮ ಕೈಯಲ್ಲಿರುವ ಫೋನ್ನಲ್ಲೇ.",
      lede2: "ಹೆಚ್ಚಿನ ದಾಖಲೆಗಳು ಚದುರಿಹೋಗಿವೆ: ಡ್ರಾಯರ್ನಲ್ಲಿ ಲ್ಯಾಬ್ ಪೇಪರ್, ಚಾಟ್ನಲ್ಲಿ ಪ್ರಿಸ್ಕ್ರಿಪ್ಷನ್, ನೆನಪಿದ್ದು ಬರೆಯದ ಮೌಲ್ಯ. ಮುಖ್ಯವಾದ ವಿವರಗಳನ್ನೆಲ್ಲ ನಾವು ಒಂದೇ ಶಾಂತ ಸ್ಥಳಕ್ಕೆ ತರುತ್ತೇವೆ.",
      "cta-create": "ನಿಮ್ಮ ಖಾತೆ ತೆರೆಯಿರಿ",
      "cta-how": "ಇದು ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ ನೋಡಿ",
      "rec-kicker": "ನನ್ನ ಆರೋಗ್ಯ ಕಾರ್ಡ್",
      "rec-name": "ರಿಷಿ ಕಿರಣ್",
      "rec-meta": "ಪುರುಷ · 29 ವರ್ಷ · O+",
      "rec-allergy": "ಅಲರ್ಜಿ",
      "rec-penicillin": "ಪೆನಿಸಿಲಿನ್",
      "rec-lastupdated": "ಕೊನೆಯದಾಗಿ ನವೀಕರಿಸಿದ್ದು",
      "rec-18aug": "18 ಆಗಸ್ಟ್",
      "rec-meds": "ಪ್ರಸ್ತುತ ಔಷಧಗಳು",
      "rec-2": "2",
      "rec-reports": "ಇತ್ತೀಚಿನ ವರದಿಗಳು",
      "rec-7": "7",
      "rec-profiles": "ಕುಟುಂಬ ಪ್ರೊಫೈಲ್ಗಳು",
      "rec-3": "3",
      "rec-latest": "ಇತ್ತೀಚಿನ ವರದಿ",
      "rec-cbc": "ಪೂರ್ಣ ರಕ್ತ ಪರೀಕ್ಷೆ",
      "rec-added": "12 ಆಗಸ್ಟ್ ಸೇರಿಸಲಾಗಿದೆ",
      caption: "Fig. 1 — ಉದಾಹರಣೆ ದಾಖಲೆ",
      "s1-h": "ಇದು ಏನು ಮಾಡುತ್ತದೆ",
      "s1-p": "Bharath Reports ನಿಮ್ಮ ಆರೋಗ್ಯ ವಿವರಗಳನ್ನು ಎಚ್ಚರಿಕೆಯಿಂದ — ದಿನಾಂಕ ಮತ್ತು ವ್ಯಕ್ತಿಯ ಪ್ರಕಾರ — ಇಡುತ್ತದೆ. ನೆನಪಿಟ್ಟುಕೊಳ್ಳುವ ಅಥವಾ ಹುಡುಕುವ ಕೆಲಸ ಇರುವುದಿಲ್ಲ.",
      "s1-dt1": "ವರದಿಗಳು ವ್ಯವಸ್ಥಿತವಾಗಿರುತ್ತವೆ",
      "s1-dd1": "ಲ್ಯಾಬ್ ಮೌಲ್ಯಗಳು, ಪ್ರಿಸ್ಕ್ರಿಪ್ಷನ್ಗಳು, ಟಿಪ್ಪಣಿಗಳು — ದಿನಾಂಕ ಮತ್ತು ವ್ಯಕ್ತಿಯ ಪ್ರಕಾರ. ಹಳೆಯ ಚಾಟ್ಗಳಲ್ಲಿ ಹುಡುಕುವ ಅಗತ್ಯವಿಲ್ಲ.",
      "s1-dt2": "ನಿಮ್ಮ ಕುಟುಂಬಕ್ಕೆ ಒಂದೇ ಸ್ಥಳ",
      "s1-dd2": "ಪೋಷಕರು, ಮಕ್ಕಳು, ನೀವು ನೋಡಿಕೊಳ್ಳುವವರಿಗೆ ಪ್ರತ್ಯೇಕ ಪ್ರೊಫೈಲ್ಗಳು — ಎಲ್ಲವೂ ಒಂದೇ ಖಾತೆಯಲ್ಲಿ.",
      "s1-dt3": "ನಿಮ್ಮ ವಿವರಗಳು ಒಂದೇ ನೋಟದಲ್ಲಿ",
      "s1-dd3": "ಅಲರ್ಜಿಗಳು, ಔಷಧಗಳು, ಸ್ಥಿತಿಗಳು, ಇತ್ತೀಚಿನ ಫಲಿತಾಂಶಗಳು — ಬೇಕಾದಾಗ ಎಲ್ಲವೂ ಒಂದೇ ಕಡೆ.",
      "s2-h": "ನಿಮ್ಮ ಕುಟುಂಬಕ್ಕೆ",
      "s2-p": "ಪ್ರತಿ ವ್ಯಕ್ತಿಗೂ ಅವರ ಸ್ವಂತ ದಾಖಲೆ ಇರುತ್ತದೆ. ನಿಮಗೆ ಸಂಪೂರ್ಣ ನೋಟ ಸಿಗುತ್ತದೆ — ಸರಿಯಾದ ದಾಖಲೆಯನ್ನು ಸರಿಯಾದ ಸಮಯದಲ್ಲಿ ಹುಡುಕುವಷ್ಟು ಹತ್ತಿರ, ಪ್ರತಿಯೊಬ್ಬರ ವಿವರಗಳು ಅವರದ್ದಾಗಿಯೇ ಉಳಿಯುವಷ್ಟು ದೂರ.",
      "s2-li1": "ಪ್ರತಿ ಕುಟುಂಬ ಸದಸ್ಯರಿಗೂ ಪ್ರತ್ಯೇಕ ಪ್ರೊಫೈಲ್",
      "s2-li2": "ಮುಖ್ಯ ಅಲರ್ಜಿಗಳು ಮತ್ತು ಔಷಧಗಳು ಮುಂದೆ ಇರುತ್ತವೆ",
      "s2-li3": "ನಿಮ್ಮ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯಿಂದ ಪ್ರವೇಶ ದೃಢೀಕರಣ",
      "s3-h": "ಹೇಗೆ ಪ್ರಾರಂಭಿಸುವುದು",
      "s3-step1-h": "ನಿಮ್ಮ ಖಾತೆ ತೆರೆಯಿರಿ",
      "s3-step1-p": "ನಿಮ್ಮ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯಿಂದ ಸುರಕ್ಷಿತವಾಗಿ ಸೈನ್ ಇನ್ ಆಗಿ.",
      "s3-step2-h": "ಕುಟುಂಬ ಪ್ರೊಫೈಲ್ ಸೇರಿಸಿ",
      "s3-step2-p": "ನಿಮ್ಮಿಂದ ಪ್ರಾರಂಭಿಸಿ, ನಂತರ ನೀವು ನೋಡಿಕೊಳ್ಳುವವರನ್ನು ಸೇರಿಸಿ.",
      "s3-step3-h": "ನಿಮ್ಮ ಆರೋಗ್ಯ ಇತಿಹಾಸ ನಿರ್ಮಿಸಿ",
      "s3-step3-p": "ವರದಿ ಮೌಲ್ಯಗಳು ಮತ್ತು ಮುಖ್ಯ ವೈದ್ಯಕೀಯ ಟಿಪ್ಪಣಿಗಳನ್ನು ಟೈಪ್ ಮಾಡಿ.",
      "s4-h": "ಗೌಪ್ಯತೆ",
      "s4-p": "ನಿಮ್ಮ ಕುಟುಂಬದ ಆರೋಗ್ಯ ಕಥೆ ಒಟ್ಟಿಗೆ ಇರುತ್ತದೆ, ಆದರೆ ರಕ್ಷಣೆಯೊಂದಿಗೆ. ಪ್ರತಿ ವ್ಯಕ್ತಿಯ ವಿವರಗಳು ಅವರ ಸ್ವಂತ ಪ್ರೊಫೈಲ್ನಲ್ಲಿ ಇರುತ್ತವೆ. ನಿಮ್ಮ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯಿಂದ ದೃಢೀಕರಿಸಿದ ನಂತರವೇ ಏನನ್ನೂ ನೋಡಲು ಸಾಧ್ಯ.",
      "closing-h": "ನಿಮ್ಮ ದಾಖಲೆಗಳು ನೆನಪಿಡಲು ಯೋಗ್ಯವಾಗಿವೆ.",
      "closing-p": "ಪ್ರಾರಂಭಿಸಲು ಸುಲಭ. ಇಡಲು ಸರಳ. ನೀವು ನೋಡಿಕೊಳ್ಳುವ ಪ್ರತಿಯೊಬ್ಬರಿಗಾಗಿ.",
      "closing-cta": "ನಿಮ್ಮ ಆರೋಗ್ಯ ಕಥೆ ಪ್ರಾರಂಭಿಸಿ",
      "foot-brand": "Bharath Reports — ಭಾರತೀಯ ಕುಟುಂಬಗಳಿಗೆ ವೈಯಕ್ತಿಕ ಆರೋಗ್ಯ ದಾಖಲೆಗಳು.",
      "foot-line1": "ನಿಮ್ಮ ದಾಖಲೆಗಳನ್ನು ವ್ಯವಸ್ಥಿತವಾಗಿ ಇಡುತ್ತದೆ. ವೈದ್ಯಕೀಯ ಸಲಹೆ ನೀಡುವುದಿಲ್ಲ.",
      "foot-line2": "ಮಾದರಿ: OTP ಕಳುಹಿಸುವುದು, ಖಾತೆ ತೆರೆಯುವುದು, ದಾಖಲೆ ಸಂಗ್ರಹ ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ.",
      "foot-copy": "© 2026 Bharath Reports"
    }
  };

  var LANG_KEY = "br-lang";
  var DEFAULT = "en";

  function apply(lang) {
    if (!I18N[lang]) lang = DEFAULT;
    var t = I18N[lang];
    document.documentElement.lang = lang;
    document.title = t.title;

    var meta = document.querySelector('meta[name="description"]');
    if (meta && t.meta) meta.setAttribute("content", t.meta);

    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var k = el.getAttribute("data-i18n");
      if (t[k] != null) el.textContent = t[k];
    });

    document.querySelectorAll("[data-i18n-html]").forEach(function (el) {
      var k = el.getAttribute("data-i18n-html");
      if (t[k] != null) el.innerHTML = t[k];
    });

    var sel = document.getElementById("lang-select");
    if (sel) {
      sel.value = lang;
      sel.setAttribute("aria-label", t["lang-label"]);
    }
  }

  function init() {
    var sel = document.getElementById("lang-select");
    var saved = DEFAULT;
    try { saved = localStorage.getItem(LANG_KEY) || DEFAULT; } catch (e) { /* ignore */ }
    apply(saved);

    if (sel) {
      sel.addEventListener("change", function () {
        try { localStorage.setItem(LANG_KEY, sel.value); } catch (e) { /* ignore */ }
        apply(sel.value);
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
