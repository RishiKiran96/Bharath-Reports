// Pure helpers to map report/report_result rows to form drafts and back.
import type { Report, ReportResult, ResultFlag } from "./types";

export interface ReportResultDraft {
  key: string;
  test_name: string;
  result_value: string;
  unit: string;
  reference_range: string;
  flag: "" | ResultFlag;
}

export function resultsToDrafts(results: ReportResult[]): ReportResultDraft[] {
  return results.map((r) => ({
    key: `row-${r.id}`,
    test_name: r.test_name,
    result_value: r.result_value,
    unit: r.unit ?? "",
    reference_range: r.reference_range ?? "",
    flag: r.flag ?? "",
  }));
}

export function reportToFormValues(report: Report): {
  title: string;
  report_date: Date | null;
  lab_name: string;
  notes: string;
} {
  return {
    title: report.title,
    report_date: report.report_date ? new Date(`${report.report_date}T00:00:00`) : null,
    lab_name: report.lab_name ?? "",
    notes: report.notes ?? "",
  };
}
