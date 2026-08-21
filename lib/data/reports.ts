// Reports + report_results repository. The parent report is inserted first,
// then its results; child rows resolve permission through report -> person,
// so a guessed parent UUID never grants write access (DB1 policy design).
import { getSupabaseBrowser } from "@/lib/supabase/browser";
import type { Report, ReportInput, ReportResult, ReportResultInput } from "@/lib/domain/types";
import { describeError } from "./errors";

export interface ReportWithResults extends Report {
  results: ReportResult[];
}

export async function listReports(personId: string): Promise<Report[]> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("reports")
    .select("*")
    .eq("person_id", personId)
    .order("report_date", { ascending: false });
  if (error) throw describeError(error);
  return (data ?? []) as Report[];
}

export async function getReport(reportId: string): Promise<Report | null> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase.from("reports").select("*").eq("id", reportId).maybeSingle();
  if (error) throw describeError(error);
  return (data as Report | null) ?? null;
}

export async function getReportWithResults(reportId: string): Promise<ReportWithResults | null> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("reports")
    .select("*, report_results(*)")
    .eq("id", reportId)
    .maybeSingle();
  if (error) throw describeError(error);
  if (!data) return null;
  const report = data as Report & { report_results: ReportResult[] };
  const { report_results, ...rest } = report;
  return {
    ...rest,
    results: (report_results ?? []).sort((a, b) => a.sort_order - b.sort_order),
  };
}

export async function createReportWithResults(
  input: ReportInput,
  results: Omit<ReportResultInput, "report_id">[]
): Promise<ReportWithResults> {
  const supabase = getSupabaseBrowser();

  const { data: parent, error: parentError } = await supabase
    .from("reports")
    .insert({
      person_id: input.person_id,
      report_date: input.report_date,
      lab_name: input.lab_name ?? null,
      title: input.title,
      notes: input.notes ?? null,
    })
    .select()
    .single();
  if (parentError) throw describeError(parentError);
  const report = parent as Report;

  if (results.length > 0) {
    const { error: resultsError } = await supabase.from("report_results").insert(
      results.map((r, index) => ({
        report_id: report.id,
        test_name: r.test_name,
        result_value: r.result_value,
        unit: r.unit ?? null,
        reference_range: r.reference_range ?? null,
        flag: r.flag ?? null,
        sort_order: r.sort_order ?? index,
      }))
    );
    if (resultsError) {
      // Best-effort cleanup so a partial parent without rows is not left
      // behind when the child insert fails (RLS-denied, validation, network).
      await supabase.from("reports").delete().eq("id", report.id);
      throw describeError(resultsError);
    }
  }

  return getReportWithResults(report.id) as Promise<ReportWithResults>;
}

export async function updateReport(reportId: string, input: ReportInput): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase
    .from("reports")
    .update({
      report_date: input.report_date,
      lab_name: input.lab_name ?? null,
      title: input.title,
      notes: input.notes ?? null,
    })
    .eq("id", reportId);
  if (error) throw describeError(error);
}

export async function deleteReport(reportId: string): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase.from("reports").delete().eq("id", reportId);
  if (error) throw describeError(error);
}

export async function createResult(input: ReportResultInput): Promise<ReportResult> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("report_results")
    .insert({
      report_id: input.report_id,
      test_name: input.test_name,
      result_value: input.result_value,
      unit: input.unit ?? null,
      reference_range: input.reference_range ?? null,
      flag: input.flag ?? null,
      sort_order: input.sort_order ?? 0,
    })
    .select()
    .single();
  if (error) throw describeError(error);
  return data as ReportResult;
}

export async function updateResult(
  resultId: string,
  input: Omit<ReportResultInput, "report_id">
): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase
    .from("report_results")
    .update({
      test_name: input.test_name,
      result_value: input.result_value,
      unit: input.unit ?? null,
      reference_range: input.reference_range ?? null,
      flag: input.flag ?? null,
      sort_order: input.sort_order ?? 0,
    })
    .eq("id", resultId);
  if (error) throw describeError(error);
}

export async function deleteResult(resultId: string): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase.from("report_results").delete().eq("id", resultId);
  if (error) throw describeError(error);
}
