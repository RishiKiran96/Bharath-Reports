# Product continuation — 2026-09-07

Authority: founder's request to continue the B7/F7 checkpoint, choose useful behavior for the tabs, improve design/usability, support inexpensive OCR/PDF extraction without storing original files, and prepare a cheap monthly subscription with price to be decided later.

This writable continuation copies the uncommitted self-hosted worktree at `C:/Users/risky/Documents/BlueArrow-agent-worktrees/self-hosted-vps`, based on `7699a0a`. The source worktree and the dirty archival application in the parent directory are preserved. Generated outputs, credentials, sessions and dependency directories were excluded. Changes here are the new continuation until reconciled with that worktree; no branch change or deployment is implied.

## Implementation decisions

- Finish B7/F7 integration: report editing, family links, trilingual strings and guarded asynchronous UI.
- Diabetes: record glucose and HbA1c, filter history, show comparable-unit trends and export the underlying records. Hypertension: paired systolic/diastolic readings and optional pulse, dated history, comparable measurements. Both use existing authenticated report persistence, never browser health storage. Describe observations without diagnosis, treatment or invented targets.
- Family Care keeps the consent boundary: linking does not expose another adult's records. Make that limitation clear; a higher paid family limit never grants medical access.
- Free includes manual text records, care logs and export. Plus is a monthly subscription with configurable price and enforced server entitlements. Price remains unset, payment activation unavailable until real provider configuration. No fake checkout or client-controlled entitlement upgrade. Cancellation/expiry preserves existing records and export.
- Originals are transient. No file/object store, disk upload, PDF/image database field or medical logging. PDF text extraction precedes model use. Use only configured inexpensive model IDs; no expensive fallback. Extracted data remains an editable draft until the user confirms saving.
- Do not mislabel image-only/scanned PDF as a nonmedical document. Return an actionable response if text extraction is unsupported. Bound parser work, concurrent extraction, requests and model output; never silently truncate a PDF into an apparently complete report.
- Add meaningful tests for authorization/quotas, draft review, care aggregation and localization. Run suites sequentially where memory matters.

## Execution and launch

Lead integrates and independently verifies; at most three bounded low-cost Pi workers. Workers use `apply_patch` for source edits, own disjoint paths, do not delegate, deploy, read credentials or modify the original worktree. Worker success is not accepted until checks pass.

Synthetic-only status remains. Existing operational, authentication/provider, consent, live PostgreSQL concurrency, backup/restore and real-data release gates remain. Nothing in this wave authorizes production restart or real patient data. The legacy Sites metadata is historical; ADR-003's explicit single-VPS direction takes precedence over a cloud Sites publishing workflow.
