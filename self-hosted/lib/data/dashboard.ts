import type { Report } from "../api/client.ts";
import { collectBpEntries, collectGlucoseEntries, collectHba1cEntries } from "./care.ts";

/** The dashboard can offer care shortcuts when every saved result is
 * displayed in one of the care areas. Mixed lab reports, incomplete readings,
 * and unsupported values still remain in the normal report list. */
export function careOnlySummary(reports: Report[]) {
  if (reports.length === 0) return null;
  const glucose = collectGlucoseEntries(reports);
  const hba1c = collectHba1cEntries(reports);
  const bp = collectBpEntries(reports);
  const covered = new Map<string, Set<number>>();
  function include(reportId: string, index: number) {
    const indices = covered.get(reportId) ?? new Set<number>();
    indices.add(index);
    covered.set(reportId, indices);
  }
  for (const entry of [...glucose, ...hba1c]) include(entry.reportId, entry.resultIndex);
  for (const entry of bp) {
    include(entry.reportId, entry.systolicIndex);
    include(entry.reportId, entry.diastolicIndex);
    if (entry.pulseIndex !== null) include(entry.reportId, entry.pulseIndex);
  }
  if (reports.some(report => covered.get(report.id)?.size !== report.results.length)) return null;
  return { diabetes: glucose.length > 0 || hba1c.length > 0, hypertension: bp.length > 0 };
}

/** Care navigation plus report-list projection. Care readings are omitted from
 * the reports view, while metadata-only rows keep the original report
 * manageable and searchable there. */
export function careReadingsSummary(reports: Report[]) {
  const glucose = collectGlucoseEntries(reports);
  const hba1c = collectHba1cEntries(reports);
  const bp = collectBpEntries(reports);
  const covered = new Map<string, Set<number>>();
  function include(reportId: string, index: number) {
    const indices = covered.get(reportId) ?? new Set<number>();
    indices.add(index);
    covered.set(reportId, indices);
  }
  for (const entry of [...glucose, ...hba1c]) include(entry.reportId, entry.resultIndex);
  for (const entry of bp) {
    include(entry.reportId, entry.systolicIndex);
    include(entry.reportId, entry.diastolicIndex);
    if (entry.pulseIndex !== null) include(entry.reportId, entry.pulseIndex);
  }
  const visibleReports = reports.map(report => {
    const indices = covered.get(report.id);
    if (!indices) return report;
    return { ...report, results: report.results.filter((_, index) => !indices.has(index)) };
  });
  return {
    diabetes: glucose.length > 0 || hba1c.length > 0,
    hypertension: bp.length > 0,
    visibleReports,
  };
}

/** Counts hidden care results so whole-report actions can disclose their scope. */
export function hiddenCareResultCounts(report: Report) {
  const glucose = new Set([...collectGlucoseEntries([report]), ...collectHba1cEntries([report])]
    .map(entry => entry.resultIndex));
  const bloodPressure = new Set<number>();
  for (const entry of collectBpEntries([report])) {
    bloodPressure.add(entry.systolicIndex);
    bloodPressure.add(entry.diastolicIndex);
    if (entry.pulseIndex !== null) bloodPressure.add(entry.pulseIndex);
  }
  return { glucose: glucose.size, bloodPressure: bloodPressure.size };
}
