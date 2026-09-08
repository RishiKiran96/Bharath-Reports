# Blood Test Catalog (for dropdown + uniform test names)

Status: data gathered only — implementation is a **later task**.
Owner: Bharath Reports (Project Blue Arrow)
Related: `lib/data/blood-tests.ts`, `components/reports/ResultRowsEditor.tsx`, `lib/domain/types.ts`

## Why this exists

The report form currently lets users type the test name as free text
(`ReportResult.test_name`). That causes inconsistency — the same test appears as
"Hb", "Haemoglobin", "Hemoglobin", "HGB", etc., and reference ranges/units are
entered differently each time. We want a **dropdown** so test names are uniform,
and so selecting a test can **auto-fill `unit` and `reference_range`** for the
row (still editable).

This document + the data file capture the test names and typical adult normal
ranges now, so the dropdown can be built later without re-gathering data.

## Where the dropdown will plug in

The row editor lives at `components/reports/ResultRowsEditor.tsx`. Each row maps
to a `report_results` record with these columns:

| Column           | Type         | Dropdown behaviour                        |
| ---------------- | ------------ | ----------------------------------------- |
| `test_name`      | string       | Set from the selected catalog `name`      |
| `unit`           | string?      | Pre-filled from catalog `unit` (editable) |
| `reference_range`| string?      | Pre-filled from catalog `referenceRange`  |
| `result_value`   | string       | User enters                              |
| `flag`           | enum         | Manual (normal/high/low/abnormal) — or auto later |

Model: `lib/domain/types.ts` → `ReportResult` / `ReportResultInput`.

The dropdown is a **searchable** `Select` (many tests), grouped by panel
(`bloodTestsByPanel()` already returns the Mantine `Select` data shape).

## Data file

`lib/data/blood-tests.ts` exports:

- `BloodPanel` — 16 panel groupings.
- `BloodTestRef` — `{ id, name, aliases, panel, unit, referenceRange, notes? }`.
- `BLOOD_TESTS` — the catalog (~140 entries).
- `findBloodTests(query)` — match by canonical name **or** alias (case/space-insensitive) so pasted or typed variants still resolve to the same canonical test.
- `getBloodTest(id)` and `bloodTestsByPanel()` — helpers for the future UI.

`aliases` are the key to uniformity: users often type "SGPT", "Hb", "FBS",
"25-OH Vit D", "Trop I", etc. These map to one canonical `name`.

## Coverage by panel

| Panel | Typical entries (count) |
| --- | --- |
| Complete Blood Count (CBC) | Hemoglobin, Hematocrit, RBC, MCV, MCH, MCHC, RDW, WBC, differential (N/L/M/E/B), Platelets, MPV, PDW, NRBC |
| Lipid Profile | Total chol, LDL, HDL, Triglycerides, VLDL, Non-HDL, ApoB, ApoA1, Lp(a) |
| Liver Function Tests (LFT) | Total/Direct/Indirect bilirubin, ALT, AST, ALP, GGT, Total protein, Albumin, Globulin, A/G ratio |
| Renal / Kidney (KFT) | BUN, Urea, Creatinine, eGFR, Uric acid, BUN/Cr ratio, Cystatin C |
| Blood Sugar / Diabetes | FBS, PPBS, RBS, HbA1c, OGTT, Fasting insulin, HOMA-IR, C-peptide, Fructosamine |
| Thyroid | TSH, Free/Total T4, Free/Total T3, Reverse T3, anti-TPO, anti-TG, Thyroglobulin |
| Electrolytes & Minerals | Na, K, Cl, HCO3, Ca (total/ionized), Phosphate, Mg, Zn |
| Iron Studies | Serum iron, TIBC, Transferrin, TSAT, Ferritin, UIBC |
| Cardiac Markers | Troponin I/T, CK, CK-MB, BNP, NT-proBNP, Homocysteine, hs-CRP |
| Coagulation / Clotting | PT, INR, aPTT, Fibrinogen, D-Dimer, Bleeding time, Protein C/S |
| Vitamins & Nutrients | Vitamin D (25-OH), B12, Folate, B6, A, E |
| Inflammatory / Autoimmune | CRP, ESR, RF, ANA, anti-CCP |
| Serum Proteins | Total protein, Albumin, Globulin, SPEP |
| Enzymes | LDH, Amylase, Lipase |
| Hormones | Total/Free testosterone, Prolactin, Cortisol, PTH, DHEA-S, LH, FSH |
| Tumor Markers | PSA, CA-125, CA 19-9, CEA, AFP, CA 15-3 |

## Normal ranges — sources & caveats

Ranges in `blood-tests.ts` are **typical adult reference values**, compiled from:

- NCBI Bookshelf / Open RN *Health Alterations*, Appendix A — Normal Reference
  Ranges (2024), which in turn cites Medscape "Lab values, normal adult"
  (https://ncbi.nlm.nih.gov/books/NBK613071/)
- Cleveland Clinic CBC reference (https://my.clevelandclinic.org/health/diagnostics/4053-complete-blood-count)
- BloodBook normal ranges chart (https://www.bloodbook.com/blood-test-reference-ranges/)

**Caveats — read before shipping:**

1. **Ranges are lab-specific.** Sex, age, analyzer, and assay method all change
   the interval. Many labs print slightly different cut-offs (e.g. WBC
   4,000–10,000 vs 4,500–11,000; ferritin; troponin high-sensitivity).
2. **Never present these as diagnostic.** The catalog is for entry uniformity
   and defaults. When the user selects a test, the dropdown should pre-fill a
   sensible range, but the **printed lab range must remain editable** and users
   should be able to leave it blank or type their own.
3. **Sex-specific values** use `(M)` / `(F)` markers in the `referenceRange`
   string, mirroring how labs print them. Future auto-flagging (high/low) would
   need a person's sex + structured min/max — a larger follow-up, not needed now.
4. **Reference ranges change over time** (e.g. LDL targets, troponin assays).
   Treat this file as living data, not a static truth.

## Proposed implementation (when we get to it)

1. In `ResultRowsEditor.tsx`, replace the `test_name` `TextInput` with a
   searchable `Select` (or Autocomplete) fed by `bloodTestsByPanel()`.
2. On selection, set the row's `test_name`, `unit`, `reference_range` from the
   catalog entry (`getBloodTest`). Keep unit/reference editable.
3. Keep a way to add a **custom/free-text** test not in the catalog (tests do
   vary by lab), but optionally suggest the closest catalog match via
   `findBloodTests()` to keep future data uniform.
4. Consider localizing canonical names (en/te/kn) later if needed for
   non-English users — the catalog stores the English canonical name for now.
5. Add the dropdown work as a task in the plan tracker (see
   `docs/plan/TASKS.md` conventions) before coding.

## Medical disclaimer

This catalog is provided for record-keeping and entry uniformity, not as
medical advice. Diagnosis and interpretation of lab results should always be
done by a qualified clinician using the reference range printed on the actual
lab report.
