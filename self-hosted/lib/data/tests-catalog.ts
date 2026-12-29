// ---------------------------------------------------------------------------
// Canonical catalog of common blood tests + typical adult reference ranges.
//
// Purpose: single source of truth for the "test name" dropdown in the
// report form (ResultRowsEditor / OCR draft review). Selecting a catalog
// entry backfills the free-text test name (uniform spelling), plus sensible
// `unit` and `referenceRange` defaults for the result row. Users can still
// override unit/reference after selection.
//
// IMPORTANT (medical): ranges below are TYPICAL adult reference values for
// education/uniformity only. Every lab prints its own reference interval
// (sex/age/method dependent), and the printed lab range always wins. Never
// present these as diagnostic. See docs/plan/blood-test-catalog.md.
// ---------------------------------------------------------------------------
//
// Adapted from the canonical source (lead's sibling worktree, preserved at
// .agent-runs/waves/blood-tests-reference.ts). ids, names, aliases, panels,
// units and reference ranges are copied VERBATIM — clinical values are never
// altered. Added: search()/byId()/allIds() helpers and CONDITION_SYNONYMS.

export type BloodPanel =
  | "Complete Blood Count (CBC)"
  | "Lipid Profile"
  | "Liver Function Tests (LFT)"
  | "Renal / Kidney Function (KFT)"
  | "Blood Sugar / Diabetes"
  | "Thyroid"
  | "Electrolytes & Minerals"
  | "Iron Studies"
  | "Cardiac Markers"
  | "Coagulation / Clotting"
  | "Vitamins & Nutrients"
  | "Inflammatory / Autoimmune"
  | "Serum Proteins"
  | "Enzymes"
  | "Hormones"
  | "Tumor Markers"
  | "Vital signs";

export interface CatalogTest {
  /** Stable slug used as the lookup key / result testId. */
  id: string;
  /** Canonical display name (what gets written into testName). */
  name: string;
  /** Common synonyms / abbreviations for fuzzy matching of typed text. */
  aliases: string[];
  /** Panel grouping for the dropdown optgroups. */
  panel: BloodPanel;
  /** Default unit (written into the unit field). */
  unit: string;
  /**
   * Typical adult reference range as a display string (written into the
   * referenceRange field). "(M)"/"(F)" mark sex-specific values.
   */
  referenceRange: string;
  /** Optional clarification (e.g. fasting, age-dependent). */
  notes?: string;
}

export const BLOOD_PANELS: BloodPanel[] = [
  "Complete Blood Count (CBC)",
  "Lipid Profile",
  "Liver Function Tests (LFT)",
  "Renal / Kidney Function (KFT)",
  "Blood Sugar / Diabetes",
  "Thyroid",
  "Electrolytes & Minerals",
  "Iron Studies",
  "Cardiac Markers",
  "Coagulation / Clotting",
  "Vitamins & Nutrients",
  "Inflammatory / Autoimmune",
  "Serum Proteins",
  "Enzymes",
  "Hormones",
  "Tumor Markers",
];

export const TEST_CATALOG: CatalogTest[] = [
  { id: "bp_combined", name: "Blood pressure", aliases: ["BP", "Blood pressure reading", "Systolic/diastolic blood pressure"], panel: "Vital signs", unit: "mmHg", referenceRange: "" },
  { id: "bp_systolic", name: "Systolic blood pressure", aliases: ["Systolic", "Systolic BP", "SYS", "SBP"], panel: "Vital signs", unit: "mmHg", referenceRange: "" },
  { id: "bp_diastolic", name: "Diastolic blood pressure", aliases: ["Diastolic", "Diastolic BP", "DIA", "DBP"], panel: "Vital signs", unit: "mmHg", referenceRange: "" },
  { id: "pulse_rate", name: "Pulse rate", aliases: ["Pulse", "Heart rate", "PUL", "PR"], panel: "Vital signs", unit: "bpm", referenceRange: "" },
  // ---- Complete Blood Count (CBC) ---------------------------------------
  { id: "hemoglobin", name: "Hemoglobin", aliases: ["Hb", "Hgb", "Haemoglobin"], panel: "Complete Blood Count (CBC)", unit: "g/dL", referenceRange: "13.5–17.5 (M) / 12.0–15.5 (F)" },
  { id: "hematocrit", name: "Hematocrit", aliases: ["Hct", "PCV", "Packed Cell Volume", "Haematocrit"], panel: "Complete Blood Count (CBC)", unit: "%", referenceRange: "40–52 (M) / 36–47 (F)" },
  { id: "rbc", name: "Red Blood Cell Count", aliases: ["RBC", "Erythrocyte count"], panel: "Complete Blood Count (CBC)", unit: "million/µL", referenceRange: "4.5–5.9 (M) / 4.0–5.2 (F)" },
  { id: "mcv", name: "Mean Corpuscular Volume", aliases: ["MCV"], panel: "Complete Blood Count (CBC)", unit: "fL", referenceRange: "80–100" },
  { id: "mch", name: "Mean Corpuscular Hemoglobin", aliases: ["MCH"], panel: "Complete Blood Count (CBC)", unit: "pg", referenceRange: "27–33" },
  { id: "mchc", name: "Mean Corpuscular Hemoglobin Concentration", aliases: ["MCHC"], panel: "Complete Blood Count (CBC)", unit: "g/dL", referenceRange: "32–36" },
  { id: "rdw", name: "Red Cell Distribution Width", aliases: ["RDW", "RDW-CV"], panel: "Complete Blood Count (CBC)", unit: "%", referenceRange: "11.5–14.5" },
  { id: "wbc", name: "White Blood Cell Count", aliases: ["WBC", "Leucocyte count", "TLC", "Total Leucocyte Count"], panel: "Complete Blood Count (CBC)", unit: "/µL", referenceRange: "4,000–11,000" },
  { id: "neutrophils", name: "Neutrophils", aliases: ["Neutrophil", "Neutro", "N"], panel: "Complete Blood Count (CBC)", unit: "%", referenceRange: "46–78" },
  { id: "lymphocytes", name: "Lymphocytes", aliases: ["Lymphocyte", "Lympho", "L"], panel: "Complete Blood Count (CBC)", unit: "%", referenceRange: "18–52" },
  { id: "monocytes", name: "Monocytes", aliases: ["Monocyte", "Mono", "M"], panel: "Complete Blood Count (CBC)", unit: "%", referenceRange: "3–10" },
  { id: "eosinophils", name: "Eosinophils", aliases: ["Eosinophil", "Eosino", "E"], panel: "Complete Blood Count (CBC)", unit: "%", referenceRange: "0–6" },
  { id: "basophils", name: "Basophils", aliases: ["Basophil", "Baso", "B"], panel: "Complete Blood Count (CBC)", unit: "%", referenceRange: "0–3" },
  { id: "platelets", name: "Platelet Count", aliases: ["PLT", "Thrombocyte count", "Platelets"], panel: "Complete Blood Count (CBC)", unit: "/µL", referenceRange: "150,000–400,000" },
  { id: "mpv", name: "Mean Platelet Volume", aliases: ["MPV"], panel: "Complete Blood Count (CBC)", unit: "fL", referenceRange: "7.5–12.5" },
  { id: "pdw", name: "Platelet Distribution Width", aliases: ["PDW"], panel: "Complete Blood Count (CBC)", unit: "%", referenceRange: "9–14" },
  { id: "nucleated_rbc", name: "Nucleated RBC", aliases: ["NRBC", "Nucleated Red Blood Cell"], panel: "Complete Blood Count (CBC)", unit: "/100 WBC", referenceRange: "0", notes: "Absent in healthy adults" },

  // ---- Lipid Profile ------------------------------------------------------
  { id: "total_cholesterol", name: "Total Cholesterol", aliases: ["Cholesterol", "TC"], panel: "Lipid Profile", unit: "mg/dL", referenceRange: "<200 (desirable)", notes: "200–239 borderline high; ≥240 high" },
  { id: "ldl", name: "LDL Cholesterol", aliases: ["LDL", "Low-density lipoprotein"], panel: "Lipid Profile", unit: "mg/dL", referenceRange: "<100 (optimal)", notes: "100–129 near optimal; ≥160 high" },
  { id: "hdl", name: "HDL Cholesterol", aliases: ["HDL", "High-density lipoprotein"], panel: "Lipid Profile", unit: "mg/dL", referenceRange: ">40 (M) / >50 (F)" },
  { id: "triglycerides", name: "Triglycerides", aliases: ["TG", "Triglyceride"], panel: "Lipid Profile", unit: "mg/dL", referenceRange: "<150 (fasting)", notes: "150–199 borderline high" },
  { id: "vldl", name: "VLDL Cholesterol", aliases: ["VLDL"], panel: "Lipid Profile", unit: "mg/dL", referenceRange: "5–40" },
  { id: "non_hdl", name: "Non-HDL Cholesterol", aliases: ["Non HDL", "Non-HDL-C"], panel: "Lipid Profile", unit: "mg/dL", referenceRange: "<130" },
  { id: "apob", name: "Apolipoprotein B", aliases: ["ApoB", "Apo B"], panel: "Lipid Profile", unit: "mg/dL", referenceRange: "<100" },
  { id: "apoa1", name: "Apolipoprotein A1", aliases: ["ApoA1", "Apo A1"], panel: "Lipid Profile", unit: "mg/dL", referenceRange: "115–220" },
  { id: "lpa", name: "Lipoprotein (a)", aliases: ["Lp(a)", "Lp a"], panel: "Lipid Profile", unit: "mg/dL", referenceRange: "<30", notes: "Interpretation varies by lab/assay" },

  // ---- Liver Function Tests (LFT) -----------------------------------------
  { id: "total_bilirubin", name: "Total Bilirubin", aliases: ["Bilirubin Total", "TBil"], panel: "Liver Function Tests (LFT)", unit: "mg/dL", referenceRange: "0.1–1.2" },
  { id: "direct_bilirubin", name: "Direct Bilirubin", aliases: ["Conjugated Bilirubin", "DBil"], panel: "Liver Function Tests (LFT)", unit: "mg/dL", referenceRange: "0.0–0.3" },
  { id: "indirect_bilirubin", name: "Indirect Bilirubin", aliases: ["Unconjugated Bilirubin", "IBil"], panel: "Liver Function Tests (LFT)", unit: "mg/dL", referenceRange: "0.1–0.9", notes: "Usually calculated (total − direct)" },
  { id: "alt", name: "ALT (SGPT)", aliases: ["Alanine aminotransferase", "SGPT", "Alanine transaminase"], panel: "Liver Function Tests (LFT)", unit: "U/L", referenceRange: "7–56" },
  { id: "ast", name: "AST (SGOT)", aliases: ["Aspartate aminotransferase", "SGOT", "Aspartate transaminase"], panel: "Liver Function Tests (LFT)", unit: "U/L", referenceRange: "10–40" },
  { id: "alp", name: "Alkaline Phosphatase", aliases: ["ALP", "Alk Phos", "Alkaline phosphates"], panel: "Liver Function Tests (LFT)", unit: "U/L", referenceRange: "44–147", notes: "Higher in adolescents/pregnancy; age-dependent" },
  { id: "ggt", name: "GGT (Gamma-GT)", aliases: ["Gamma-glutamyl transferase", "GGTP", "Gamma GT"], panel: "Liver Function Tests (LFT)", unit: "U/L", referenceRange: "9–48", notes: "Sex-dependent (M up to ~61)" },
  { id: "total_protein", name: "Total Protein", aliases: ["Serum protein total", "TP"], panel: "Liver Function Tests (LFT)", unit: "g/dL", referenceRange: "6.0–8.3" },
  { id: "albumin", name: "Albumin", aliases: ["Serum albumin", "ALB"], panel: "Liver Function Tests (LFT)", unit: "g/dL", referenceRange: "3.5–5.0" },
  { id: "globulin", name: "Globulin", aliases: ["Serum globulin"], panel: "Liver Function Tests (LFT)", unit: "g/dL", referenceRange: "2.0–3.5", notes: "Usually calculated (total protein − albumin)" },
  { id: "ag_ratio", name: "Albumin/Globulin Ratio", aliases: ["A/G ratio", "Albumin globulin ratio"], panel: "Liver Function Tests (LFT)", unit: "", referenceRange: "1.0–2.5" },

  // ---- Renal / Kidney Function (KFT) --------------------------------------
  { id: "bun", name: "Blood Urea Nitrogen", aliases: ["BUN", "Urea nitrogen"], panel: "Renal / Kidney Function (KFT)", unit: "mg/dL", referenceRange: "7–21" },
  { id: "urea", name: "Urea", aliases: ["Serum urea", "Blood urea"], panel: "Renal / Kidney Function (KFT)", unit: "mg/dL", referenceRange: "15–40" },
  { id: "creatinine", name: "Creatinine", aliases: ["Serum creatinine", "Creat"], panel: "Renal / Kidney Function (KFT)", unit: "mg/dL", referenceRange: "0.6–1.3 (M) / 0.5–1.1 (F)" },
  { id: "egfr", name: "eGFR", aliases: ["Estimated GFR", "GFR", "Glomerular filtration rate"], panel: "Renal / Kidney Function (KFT)", unit: "mL/min/1.73m²", referenceRange: "≥90", notes: "60–89 mildly reduced; <60 warrants attention" },
  { id: "uric_acid", name: "Uric Acid", aliases: ["Serum uric acid", "UA"], panel: "Renal / Kidney Function (KFT)", unit: "mg/dL", referenceRange: "3.5–7.2 (M) / 2.6–6.0 (F)" },
  { id: "bun_creat_ratio", name: "BUN/Creatinine Ratio", aliases: ["BUN/Cr ratio"], panel: "Renal / Kidney Function (KFT)", unit: "", referenceRange: "10–20" },
  { id: "cystatin_c", name: "Cystatin C", aliases: ["Cystatin"], panel: "Renal / Kidney Function (KFT)", unit: "mg/L", referenceRange: "0.5–1.0" },

  // ---- Blood Sugar / Diabetes ---------------------------------------------
  { id: "fbs", name: "Fasting Blood Sugar", aliases: ["FBS", "Fasting glucose", "FBG"], panel: "Blood Sugar / Diabetes", unit: "mg/dL", referenceRange: "70–100", notes: "Fasting 8+ hrs; 100–125 impaired fasting" },
  { id: "premeal_glucose", name: "Pre-meal Blood Sugar", aliases: ["Pre-meal glucose", "Preprandial glucose", "Preprandial blood sugar"], panel: "Blood Sugar / Diabetes", unit: "", referenceRange: "" },
  { id: "glucose_unspecified", name: "Blood Glucose", aliases: ["Glucose", "Blood sugar", "Blood glucose reading", "Glucometer reading", "Blood glucose (context unknown)"], panel: "Blood Sugar / Diabetes", unit: "", referenceRange: "" },
  { id: "ppbs", name: "Postprandial Blood Sugar", aliases: ["PPBS", "2h PP", "Post-meal glucose", "PP2"], panel: "Blood Sugar / Diabetes", unit: "mg/dL", referenceRange: "<140", notes: "2 hrs after a meal" },
  { id: "rbs", name: "Random Blood Sugar", aliases: ["RBS", "Random glucose", "Casual glucose"], panel: "Blood Sugar / Diabetes", unit: "mg/dL", referenceRange: "70–140" },
  { id: "hba1c", name: "HbA1c", aliases: ["Hemoglobin A1c", "Glycated hemoglobin", "A1C"], panel: "Blood Sugar / Diabetes", unit: "%", referenceRange: "4.0–5.6", notes: "5.7–6.4 prediabetes; ≥6.5 diabetes" },
  { id: "ogtt", name: "OGTT (2h glucose)", aliases: ["Oral glucose tolerance test", "GTT"], panel: "Blood Sugar / Diabetes", unit: "mg/dL", referenceRange: "<140", notes: "2h value after 75 g glucose" },
  { id: "fasting_insulin", name: "Fasting Insulin", aliases: ["Insulin", "Serum insulin"], panel: "Blood Sugar / Diabetes", unit: "µIU/mL", referenceRange: "2.6–24.9", notes: "Assay-dependent" },
  { id: "homa_ir", name: "HOMA-IR", aliases: ["Insulin resistance index"], panel: "Blood Sugar / Diabetes", unit: "", referenceRange: "<2.0", notes: "Calculated from fasting glucose × insulin" },
  { id: "c_peptide", name: "C-Peptide", aliases: ["Connecting peptide"], panel: "Blood Sugar / Diabetes", unit: "ng/mL", referenceRange: "0.8–4.0" },
  { id: "fructosamine", name: "Fructosamine", aliases: ["Glycated serum protein"], panel: "Blood Sugar / Diabetes", unit: "µmol/L", referenceRange: "200–285", notes: "Reflects ~2–3 weeks glucose control" },

  // ---- Thyroid --------------------------------------------------------------
  { id: "tsh", name: "TSH", aliases: ["Thyroid stimulating hormone", "Thyrotropin"], panel: "Thyroid", unit: "µIU/mL", referenceRange: "0.4–4.5" },
  { id: "ft4", name: "Free T4", aliases: ["Free thyroxine", "FT4"], panel: "Thyroid", unit: "ng/dL", referenceRange: "0.8–1.8" },
  { id: "total_t4", name: "Total T4", aliases: ["Thyroxine", "T4 total"], panel: "Thyroid", unit: "µg/dL", referenceRange: "4.5–12.5" },
  { id: "ft3", name: "Free T3", aliases: ["Free triiodothyronine", "FT3"], panel: "Thyroid", unit: "pg/mL", referenceRange: "2.3–4.2" },
  { id: "total_t3", name: "Total T3", aliases: ["Triiodothyronine", "T3 total"], panel: "Thyroid", unit: "ng/dL", referenceRange: "80–200" },
  { id: "reverse_t3", name: "Reverse T3", aliases: ["rT3"], panel: "Thyroid", unit: "ng/dL", referenceRange: "10–24", notes: "Not routine" },
  { id: "anti_tpo", name: "Thyroid Peroxidase Antibody", aliases: ["Anti-TPO", "TPO antibody", "TPOAb"], panel: "Thyroid", unit: "IU/mL", referenceRange: "<35" },
  { id: "anti_tg", name: "Thyroglobulin Antibody", aliases: ["Anti-TG", "TgAb", "TG antibody"], panel: "Thyroid", unit: "IU/mL", referenceRange: "<40", notes: "Reference varies by assay" },
  { id: "thyroglobulin", name: "Thyroglobulin", aliases: ["TG", "Tg"], panel: "Thyroid", unit: "ng/mL", referenceRange: "3–40" },

  // ---- Electrolytes & Minerals ---------------------------------------------
  { id: "sodium", name: "Sodium", aliases: ["Na", "Serum sodium"], panel: "Electrolytes & Minerals", unit: "mmol/L", referenceRange: "135–145" },
  { id: "potassium", name: "Potassium", aliases: ["K", "Serum potassium"], panel: "Electrolytes & Minerals", unit: "mmol/L", referenceRange: "3.5–5.0" },
  { id: "chloride", name: "Chloride", aliases: ["Cl", "Serum chloride"], panel: "Electrolytes & Minerals", unit: "mmol/L", referenceRange: "98–106" },
  { id: "bicarbonate", name: "Bicarbonate", aliases: ["HCO3", "CO2", "Total CO2"], panel: "Electrolytes & Minerals", unit: "mmol/L", referenceRange: "22–29" },
  { id: "calcium", name: "Calcium (Total)", aliases: ["Ca", "Serum calcium"], panel: "Electrolytes & Minerals", unit: "mg/dL", referenceRange: "8.5–10.5" },
  { id: "ionized_calcium", name: "Ionized Calcium", aliases: ["Ca++", "Free calcium"], panel: "Electrolytes & Minerals", unit: "mg/dL", referenceRange: "4.6–5.3" },
  { id: "phosphorus", name: "Phosphorus", aliases: ["Phosphate", "P", "Inorganic phosphate"], panel: "Electrolytes & Minerals", unit: "mg/dL", referenceRange: "2.5–4.5" },
  { id: "magnesium", name: "Magnesium", aliases: ["Mg", "Serum magnesium"], panel: "Electrolytes & Minerals", unit: "mg/dL", referenceRange: "1.7–2.2" },
  { id: "zinc", name: "Zinc", aliases: ["Serum zinc"], panel: "Electrolytes & Minerals", unit: "µg/dL", referenceRange: "70–120", notes: "Not routine" },

  // ---- Iron Studies ----------------------------------------------------------
  { id: "serum_iron", name: "Serum Iron", aliases: ["Iron", "Fe"], panel: "Iron Studies", unit: "µg/dL", referenceRange: "60–170" },
  { id: "tibc", name: "Total Iron-Binding Capacity", aliases: ["TIBC"], panel: "Iron Studies", unit: "µg/dL", referenceRange: "250–450" },
  { id: "transferrin", name: "Transferrin", aliases: ["Serum transferrin"], panel: "Iron Studies", unit: "mg/dL", referenceRange: "200–350" },
  { id: "transferrin_saturation", name: "Transferrin Saturation", aliases: ["TSAT", "Iron saturation"], panel: "Iron Studies", unit: "%", referenceRange: "20–50", notes: "Calculated (iron ÷ TIBC × 100)" },
  { id: "ferritin", name: "Ferritin", aliases: ["Serum ferritin"], panel: "Iron Studies", unit: "ng/mL", referenceRange: "20–300 (M) / 12–150 (F)" },
  { id: "uibc", name: "Unsaturated Iron-Binding Capacity", aliases: ["UIBC"], panel: "Iron Studies", unit: "µg/dL", referenceRange: "110–370" },

  // ---- Cardiac Markers --------------------------------------------------------
  { id: "troponin_i", name: "Troponin I", aliases: ["cTnI", "Trop I"], panel: "Cardiac Markers", unit: "ng/mL", referenceRange: "<0.04", notes: "High-sensitivity assays report in ng/L; 99th percentile cut-off used" },
  { id: "troponin_t", name: "Troponin T", aliases: ["cTnT", "Trop T"], panel: "Cardiac Markers", unit: "ng/mL", referenceRange: "<0.01", notes: "High-sensitivity assays report in ng/L" },
  { id: "ck", name: "Creatine Kinase (CK)", aliases: ["CPK", "Creatine phosphokinase", "Total CK"], panel: "Cardiac Markers", unit: "U/L", referenceRange: "30–200 (M) / 30–170 (F)" },
  { id: "ck_mb", name: "CK-MB", aliases: ["Creatine kinase MB", "CKMB"], panel: "Cardiac Markers", unit: "ng/mL", referenceRange: "0–4" },
  { id: "bnp", name: "BNP", aliases: ["Brain natriuretic peptide", "B-type natriuretic peptide"], panel: "Cardiac Markers", unit: "pg/mL", referenceRange: "<100" },
  { id: "nt_probnp", name: "NT-proBNP", aliases: ["N-terminal pro-BNP"], panel: "Cardiac Markers", unit: "pg/mL", referenceRange: "<125", notes: "Age-dependent; higher in elderly/renal disease" },
  { id: "homocysteine", name: "Homocysteine", aliases: ["Hcy"], panel: "Cardiac Markers", unit: "µmol/L", referenceRange: "5–15" },
  { id: "hs_crp", name: "High-sensitivity CRP", aliases: ["hsCRP", "High sensitivity C-reactive protein"], panel: "Cardiac Markers", unit: "mg/L", referenceRange: "<3", notes: "<1 low risk; >3 higher cardiovascular risk" },

  // ---- Coagulation / Clotting --------------------------------------------------
  { id: "pt", name: "Prothrombin Time", aliases: ["PT"], panel: "Coagulation / Clotting", unit: "sec", referenceRange: "11–14" },
  { id: "inr", name: "INR", aliases: ["International Normalized Ratio"], panel: "Coagulation / Clotting", unit: "", referenceRange: "0.9–1.2", notes: "Therapeutic target on warfarin usually 2–3" },
  { id: "aptt", name: "Activated Partial Thromboplastin Time", aliases: ["aPTT", "PTT"], panel: "Coagulation / Clotting", unit: "sec", referenceRange: "20–40" },
  { id: "fibrinogen", name: "Fibrinogen", aliases: ["Factor I"], panel: "Coagulation / Clotting", unit: "mg/dL", referenceRange: "200–400" },
  { id: "d_dimer", name: "D-Dimer", aliases: ["D dimer"], panel: "Coagulation / Clotting", unit: "ng/mL", referenceRange: "<500", notes: "Age-adjusted cut-offs used; also elevated in many non-VTE conditions" },
  { id: "bleeding_time", name: "Bleeding Time", aliases: ["BT", "Ivy bleeding time"], panel: "Coagulation / Clotting", unit: "min", referenceRange: "1–6" },
  { id: "protein_c", name: "Protein C", aliases: ["Protein C activity"], panel: "Coagulation / Clotting", unit: "%", referenceRange: "70–140" },
  { id: "protein_s", name: "Protein S", aliases: ["Protein S activity"], panel: "Coagulation / Clotting", unit: "%", referenceRange: "60–140" },

  // ---- Vitamins & Nutrients -----------------------------------------------------
  { id: "vitamin_d", name: "Vitamin D (25-OH)", aliases: ["25-OH Vitamin D", "25 hydroxyvitamin D", "Vit D", "Vitamin D", "Vit D3"], panel: "Vitamins & Nutrients", unit: "ng/mL", referenceRange: "30–100", notes: "<20 deficient; 20–29 insufficient (some labs differ)" },
  { id: "vitamin_b12", name: "Vitamin B12", aliases: ["Cobalamin", "B12", "Cyanocobalamin", "Vit B12"], panel: "Vitamins & Nutrients", unit: "pg/mL", referenceRange: "200–900" },
  { id: "folate", name: "Folate", aliases: ["Folic acid", "Vitamin B9"], panel: "Vitamins & Nutrients", unit: "ng/mL", referenceRange: "3.1–20" },
  { id: "vitamin_b6", name: "Vitamin B6", aliases: ["Pyridoxine"], panel: "Vitamins & Nutrients", unit: "nmol/L", referenceRange: "20–125", notes: "Not routine" },
  { id: "vitamin_a", name: "Vitamin A", aliases: ["Retinol"], panel: "Vitamins & Nutrients", unit: "µg/dL", referenceRange: "30–80", notes: "Not routine" },
  { id: "vitamin_e", name: "Vitamin E", aliases: ["Tocopherol"], panel: "Vitamins & Nutrients", unit: "mg/L", referenceRange: "5–20", notes: "Not routine" },

  // ---- Inflammatory / Autoimmune --------------------------------------------------
  { id: "crp", name: "C-Reactive Protein", aliases: ["CRP", "Quantitative CRP"], panel: "Inflammatory / Autoimmune", unit: "mg/L", referenceRange: "<5", notes: "Infection/inflammation marker; non-specific" },
  { id: "esr", name: "Erythrocyte Sedimentation Rate", aliases: ["ESR", "Sedimentation rate", "Sed rate"], panel: "Inflammatory / Autoimmune", unit: "mm/hr", referenceRange: "0–20 (M) / 0–30 (F)", notes: "Rises with age; sex-dependent" },
  { id: "rf", name: "Rheumatoid Factor", aliases: ["RF"], panel: "Inflammatory / Autoimmune", unit: "IU/mL", referenceRange: "<14", notes: "Reference varies by lab" },
  { id: "ana", name: "Antinuclear Antibody", aliases: ["ANA"], panel: "Inflammatory / Autoimmune", unit: "titer", referenceRange: "Negative (<1:40)", notes: "Reported as titer + pattern" },
  { id: "anti_ccp", name: "Anti-CCP", aliases: ["Cyclic citrullinated peptide antibody", "CCP antibody"], panel: "Inflammatory / Autoimmune", unit: "U/mL", referenceRange: "<20", notes: "Reference varies by assay" },

  // ---- Serum Proteins ---------------------------------------------------------------
  { id: "total_protein_sp", name: "Total Protein", aliases: ["TP", "Serum protein"], panel: "Serum Proteins", unit: "g/dL", referenceRange: "6.0–8.3" },
  { id: "albumin_sp", name: "Albumin", aliases: ["ALB", "Serum albumin"], panel: "Serum Proteins", unit: "g/dL", referenceRange: "3.5–5.0" },
  { id: "globulin_sp", name: "Globulin", aliases: ["Serum globulin"], panel: "Serum Proteins", unit: "g/dL", referenceRange: "2.0–3.5" },
  { id: "protein_electrophoresis", name: "Serum Protein Electrophoresis", aliases: ["SPEP", "Protein electrophoresis"], panel: "Serum Proteins", unit: "%", referenceRange: "Albumin 55–65", notes: "Fractions: α1 2–4, α2 7–14, β 8–12, γ 11–20" },

  // ---- Enzymes (misc) ----------------------------------------------------------------
  { id: "ldh", name: "Lactate Dehydrogenase", aliases: ["LDH", "LD"], panel: "Enzymes", unit: "U/L", referenceRange: "140–280", notes: "Reference varies by method" },
  { id: "amylase", name: "Amylase", aliases: ["Serum amylase"], panel: "Enzymes", unit: "U/L", referenceRange: "30–110" },
  { id: "lipase", name: "Lipase", aliases: ["Serum lipase"], panel: "Enzymes", unit: "U/L", referenceRange: "10–140" },

  // ---- Hormones ------------------------------------------------------------------------
  { id: "testosterone_total", name: "Testosterone (Total)", aliases: ["Total testosterone", "Testo"], panel: "Hormones", unit: "ng/dL", referenceRange: "300–1000 (M) / 15–70 (F)", notes: "Assay & time-of-day dependent" },
  { id: "free_testosterone", name: "Free Testosterone", aliases: ["Free test"], panel: "Hormones", unit: "pg/mL", referenceRange: "5–21 (M)", notes: "Method-dependent; labs vary widely" },
  { id: "prolactin", name: "Prolactin", aliases: ["PRL"], panel: "Hormones", unit: "ng/mL", referenceRange: "4–23 (F) / 4–15 (M)" },
  { id: "cortisol", name: "Cortisol (Morning)", aliases: ["Serum cortisol", "Cortisol AM"], panel: "Hormones", unit: "µg/dL", referenceRange: "6–23", notes: "Circadian; sampling time critical" },
  { id: "pth", name: "Parathyroid Hormone", aliases: ["PTH", "Intact PTH", "iPTH"], panel: "Hormones", unit: "pg/mL", referenceRange: "12–88", notes: "Interpret with serum calcium" },
  { id: "dheas", name: "DHEA-S", aliases: ["Dehydroepiandrosterone sulfate"], panel: "Hormones", unit: "µg/dL", referenceRange: "80–560 (M) / 35–430 (F)", notes: "Strongly age/sex dependent" },
  { id: "lh", name: "Luteinizing Hormone", aliases: ["LH"], panel: "Hormones", unit: "mIU/mL", referenceRange: "1.2–8.6 (M) / varies (F)", notes: "Female range varies with menstrual phase" },
  { id: "fsh", name: "Follicle-Stimulating Hormone", aliases: ["FSH"], panel: "Hormones", unit: "mIU/mL", referenceRange: "1.3–19.3 (M) / varies (F)", notes: "Female range varies with menstrual phase" },

  // ---- Tumor Markers ----------------------------------------------------------------------
  { id: "psa", name: "PSA (Total)", aliases: ["Prostate-specific antigen", "Prostate specific antigen"], panel: "Tumor Markers", unit: "ng/mL", referenceRange: "<4.0", notes: "Age-dependent; screening cut-offs differ" },
  { id: "ca125", name: "CA-125", aliases: ["Cancer antigen 125"], panel: "Tumor Markers", unit: "U/mL", referenceRange: "<35" },
  { id: "ca19_9", name: "CA 19-9", aliases: ["Carbohydrate antigen 19-9"], panel: "Tumor Markers", unit: "U/mL", referenceRange: "<37" },
  { id: "cea", name: "CEA", aliases: ["Carcinoembryonic antigen"], panel: "Tumor Markers", unit: "ng/mL", referenceRange: "<5 (non-smoker)", notes: "Higher in smokers" },
  { id: "afp", name: "Alpha-Fetoprotein", aliases: ["AFP"], panel: "Tumor Markers", unit: "ng/mL", referenceRange: "<10" },
  { id: "ca15_3", name: "CA 15-3", aliases: ["Cancer antigen 15-3"], panel: "Tumor Markers", unit: "U/mL", referenceRange: "<30", notes: "Reference varies by lab" },
];

// ---------------------------------------------------------------------------
// Search helpers (uniformity): only catalog entries are selectable, so the
// add-report and OCR review flows both resolve typed/OCR text to catalog ids.
// ---------------------------------------------------------------------------

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Top matches for a query against name + aliases. Prefix matches rank first. */
export function search(query: string): CatalogTest[] {
  const q = normalize(query);
  if (!q) return [];
  const scored: Array<{ t: CatalogTest; score: number }> = [];
  for (const t of TEST_CATALOG) {
    const name = normalize(t.name);
    const aliasHits = t.aliases.filter((a) => normalize(a).includes(q));
    if (name === q) {
      scored.push({ t, score: 0 });
    } else if (aliasHits.some((a) => normalize(a) === q)) {
      scored.push({ t, score: 1 });
    } else if (name.startsWith(q)) {
      scored.push({ t, score: 2 });
    } else if (aliasHits.some((a) => normalize(a).startsWith(q))) {
      scored.push({ t, score: 3 });
    } else if (name.includes(q)) {
      scored.push({ t, score: 4 });
    } else if (aliasHits.length > 0) {
      scored.push({ t, score: 5 });
    }
  }
  return scored.sort((a, b) => a.score - b.score).map((s) => s.t);
}

/** Find the exact catalog entry by its stable id. */
export function byId(id: string): CatalogTest | undefined {
  return TEST_CATALOG.find((t) => t.id === id);
}

/** All stable catalog ids (order matches TEST_CATALOG). */
export function allIds(): string[] {
  return TEST_CATALOG.map((t) => t.id);
}

/** Find the single closest catalog match for free/OCR text, or undefined. */
export function closestCatalog(query: string): CatalogTest | undefined {
  return search(query)[0];
}

/**
 * Exact catalog entry for a typed/OCR name: normalized equality against the
 * canonical name or any alias. Unlike search(), a merely similar name does
 * NOT count — "in the dropdown" means an exact name/alias hit.
 */
export function exactCatalogTest(query: string): CatalogTest | undefined {
  const q = normalize(query);
  if (!q) return undefined;
  return TEST_CATALOG.find(
    (t) => normalize(t.name) === q || t.aliases.some((a) => normalize(a) === q),
  );
}

/**
 * True when a result row carries a typed/OCR name that is NOT in the standard
 * catalog: no valid picked testId and no exact name/alias match. These are
 * the red-highlighted rows in the edit dialogs; they must not block saving
 * the other (standard) results.
 */
export function isNonStandardTest(testId: string, testName: string): boolean {
  if (testId && byId(testId)) return false;
  if (!testName.trim()) return false;
  return !exactCatalogTest(testName);
}

/**
 * Split result rows for saving:
 * - standard:    picked a valid catalog testId.
 * - nonStandard: typed/OCR name with no catalog entry (red-highlighted;
 *   never added on save — only the approved standard rows are saved).
 * - unconfirmed: no valid pick and either no name at all, or a name that
 *   exactly matches a catalog entry but was never picked — still needs the
 *   user to pick it from the list before saving.
 */
export function partitionResults<T extends { testId: string; testName: string }>(
  results: T[],
): { standard: T[]; nonStandard: T[]; unconfirmed: T[] } {
  const standard: T[] = [];
  const nonStandard: T[] = [];
  const unconfirmed: T[] = [];
  for (const r of results) {
    if (r.testId && byId(r.testId)) standard.push(r);
    else if (isNonStandardTest(r.testId, r.testName)) nonStandard.push(r);
    else unconfirmed.push(r);
  }
  return { standard, nonStandard, unconfirmed };
}

// ---------------------------------------------------------------------------
// Condition → test synonyms, used by live search so a plain-language condition
// ("diabetes", "thyroid", …) matches the relevant test results in the table.
// ---------------------------------------------------------------------------
export const CONDITION_SYNONYMS: Record<string, string[]> = {
  diabetes: ["glucose", "fasting blood sugar", "hba1c", "glycated hemoglobin"],
  hypertension: ["blood pressure", "systolic", "diastolic"],
  anemia: ["hemoglobin", "hematocrit"],
  thyroid: ["tsh", "t3", "t4"],
  cholesterol: ["total cholesterol", "ldl", "hdl", "triglycerides"],
  "vitamin d deficiency": ["vitamin d"],
  "iron deficiency": ["ferritin", "iron", "tibc"],
};

/**
 * Return the union of synonym terms for any condition mentioned in the query
 * (normalized, substring/prefix aware). Returns [] when no condition matches.
 * Queries shorter than 2 chars never expand (keeps live search snappy).
 */
export function conditionSynonymsFor(query: string): string[] {
  const q = normalize(query);
  if (q.length < 2) return [];
  const out = new Set<string>();
  for (const [condition, syns] of Object.entries(CONDITION_SYNONYMS)) {
    const cond = normalize(condition);
    if (q.includes(cond) || cond.includes(q)) {
      for (const s of syns) out.add(s);
    }
  }
  return Array.from(out);
}

// ---------------------------------------------------------------------------
// Panel-derived report titles (founder F7 rule): when ≥2 selected tests share
// one catalog panel, the report title becomes the panel display name instead
// of "first test + N more". Single tests keep the first-test logic.
// ---------------------------------------------------------------------------

/** Founder mapping: catalog panel → display title. Unmapped panels stay as-is. */
const PANEL_DISPLAY_TITLES: Partial<Record<BloodPanel, string>> = {
  "Complete Blood Count (CBC)": "Complete Blood Count (CBC)",
  "Lipid Profile": "Fasting Lipid Profile",
  "Renal / Kidney Function (KFT)": "Kidney Function Test (KFT)",
  "Liver Function Tests (LFT)": "Liver Function Test (LFT)",
  Thyroid: "Thyroid Profile",
  "Blood Sugar / Diabetes": "Blood Sugar Panel",
};

function panelDisplayName(panel: BloodPanel): string {
  return PANEL_DISPLAY_TITLES[panel] ?? panel;
}

/**
 * Title for a report whose rows all resolve to catalog ids. ≥2 rows sharing a
 * panel (first such panel in row order) → panel display name; otherwise the
 * classic first-test rule (single → name, several → "first + N more").
 */
export function deriveReportTitleForTests(testIds: string[]): string {
  const counts = new Map<BloodPanel, number>();
  for (const id of testIds) {
    const t = byId(id);
    if (t) counts.set(t.panel, (counts.get(t.panel) ?? 0) + 1);
  }
  for (const id of testIds) {
    const t = byId(id);
    if (t && (counts.get(t.panel) ?? 0) >= 2) return panelDisplayName(t.panel);
  }
  const names = testIds
    .map((id) => byId(id)?.name ?? "")
    .filter((n) => n.trim() !== "");
  const first = names[0]?.trim();
  if (!first) return "Report";
  if (names.length === 1) return first;
  return `${first} + ${names.length - 1} more`;
}

// ---------------------------------------------------------------------------
// Sanity warnings (advisory only — never block saving). A numeric value that
// sits outside the catalog reference range even after a plausible unit
// conversion hints at a units mix-up or a typo. The printed lab range always
// wins; this is only a gentle inline hint.
// ---------------------------------------------------------------------------

/**
 * Unit-conversion pairs: catalog value = alt-unit value × factor.
 * (Same pairs the founder listed, inverted into "convert into catalog
 * units" direction: e.g. hemoglobin g/dL↔g/L ⇒ g/L → g/dL is ×0.1.)
 */
const UNIT_CONVERSIONS: Record<string, Array<{ alt: string; factor: number }>> = {
  hemoglobin: [{ alt: "g/l", factor: 0.1 }],
  fbs: [{ alt: "mmol/l", factor: 18 }],
  ppbs: [{ alt: "mmol/l", factor: 18 }],
  rbs: [{ alt: "mmol/l", factor: 18 }],
  total_cholesterol: [{ alt: "mmol/l", factor: 38.67 }],
  ldl: [{ alt: "mmol/l", factor: 38.67 }],
  hdl: [{ alt: "mmol/l", factor: 38.67 }],
  non_hdl: [{ alt: "mmol/l", factor: 38.67 }],
  triglycerides: [{ alt: "mmol/l", factor: 88.57 }],
  creatinine: [{ alt: "µmol/l", factor: 1 / 88.4 }, { alt: "umol/l", factor: 1 / 88.4 }],
  urea: [{ alt: "mmol/l", factor: 2.8 }],
};

/** Case-insensitive (plus µ→u) unit normalization for equality checks. */
function normUnit(u: string): string {
  return u.trim().toLowerCase().replace(/µ/g, "u");
}

/** Parse "lo–hi" pairs, ">x / ≥x" lowers and "<x / ≤x" uppers from a range string. */
function parseRangeBounds(range: string): { lower?: number; upper?: number } | null {
  if (!range || range.includes(":")) return null; // titer/ratio styles never parse
  const withCommas = range.replace(/,/g, "");
  const pairStripped = withCommas.replace(/\d+(?:\.\d+)?\s*[–—-]\s*\d+(?:\.\d+)?/g, " ");
  const lowers: number[] = [];
  const uppers: number[] = [];
  for (const m of withCommas.matchAll(/(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)/g)) {
    lowers.push(Number(m[1]));
    uppers.push(Number(m[2]));
  }
  for (const m of pairStripped.matchAll(/[>≥]\s*(\d+(?:\.\d+)?)/g)) lowers.push(Number(m[1]));
  for (const m of pairStripped.matchAll(/[<≤]\s*(\d+(?:\.\d+)?)/g)) uppers.push(Number(m[1]));
  const lower = lowers.length > 0 ? Math.min(...lowers) : undefined;
  const upper = uppers.length > 0 ? Math.max(...uppers) : undefined;
  if (lower === undefined && upper === undefined) return null;
  return { lower, upper };
}

/**
 * True when the numeric value falls outside the catalog reference range after
 * accounting for a plausible unit conversion. Advisory only; unknown formats
 * and non-numeric values never warn. Unit comparison is case-insensitive.
 */
export function isSanityWarning(testId: string, value: string, unit?: string): boolean {
  const test = byId(testId);
  if (!test) return false;
  const numeric = Number(value.replace(/,/g, "").trim());
  if (!Number.isFinite(numeric)) return false;
  const bounds = parseRangeBounds(test.referenceRange);
  if (!bounds) return false;

  let comparable = numeric;
  const catalogUnit = test.unit.trim();
  const givenUnit = (unit ?? "").trim();
  if (catalogUnit === "" || normUnit(givenUnit) === normUnit(catalogUnit)) {
    // Same units (or unitless catalog entry): compare directly.
  } else {
    const conv = (UNIT_CONVERSIONS[testId] ?? []).find((c) => normUnit(c.alt) === normUnit(givenUnit));
    if (!conv) return false; // unknown unit — no reliable comparison, no alarm
    comparable = numeric * conv.factor;
  }
  const belowLow = bounds.lower !== undefined && comparable < bounds.lower;
  const aboveHigh = bounds.upper !== undefined && comparable > bounds.upper;
  return belowLow || aboveHigh;
}
