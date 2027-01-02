import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = readFileSync(new URL("../../app/records/records-view.tsx", import.meta.url), "utf8");
const tableSource = readFileSync(new URL("../../components/self-hosted/ReportsTable.tsx", import.meta.url), "utf8");
const outputSource = readFileSync(new URL("../../components/self-hosted/report-output.ts", import.meta.url), "utf8");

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

test("care-only report metadata stays available with edit and transfer actions", () => {
  assert.match(tableSource, /r\.results\.length===0\?\s*<p>\{reportT\("careOnlyResults"\)\}<\/p>/);
  assert.match(tableSource, /onEdit\(r\.id\)/);
  assert.match(tableSource, /onTransfer\(r\.id\)/);
  assert.match(tableSource, /r\.labName&&<span>\{r\.labName\}<\/span>/);
  assert.match(tableSource, /r\.notes&&<p className="report-item__notes"/);
});

test("report-level exports retain every original result", () => {
  assert.match(source, /shareReportCard\(reports\.find\(item => item\.id === report\.id\) \?\? report/);
  assert.match(source, /openReportBook\(reports, activePerson\.displayName\)/);
  assert.match(outputSource, /const rows = report\.results;/);
  assert.doesNotMatch(outputSource, /report\.results\.slice\(0,\s*14\)/);
});

test("abnormal-only remains available when search finds no abnormal report", () => {
  assert.match(source, /anyAbnormal=\{visibleReports\.some/);
  assert.match(tableSource, /const anyAbnormal=anyAbnormalProp\?\?reports\.some\(hasOutOfRange\)/);
  assert.match(tableSource, /anyAbnormal&&<button/);
});
