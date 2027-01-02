import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = readFileSync(new URL("../../app/records/records-view.tsx", import.meta.url), "utf8");

test("report-level actions use the complete report and disclose hidden care results", () => {
  assert.match(source, /shareReportCard\(reports\.find\(item => item\.id === report\.id\) \?\? report/);
  assert.match(source, /openReportBook\(reports, activePerson\.displayName\)/);
  assert.match(source, /reportT\("careScope",hiddenCareResultCounts\(confirmDelete\)\)/);
  assert.match(source, /reportT\("careScope",hiddenCareResultCounts\(transfer\)\)/);
  // Cancel only closes the confirmation; deletion and transfer remain behind
  // their separate, explicit action buttons.
  assert.match(source, /onClick=\{\(\)=>\{setConfirmDelete\(null\);setReportError\(""\);\}\}/);
  assert.match(source, /onClick=\{\(\)=>setTransfer\(null\)\}/);
});

test("abnormal-only remains available when search finds no abnormal report", () => {
  assert.match(source, /anyAbnormal=\{visibleReports\.some/);
});
