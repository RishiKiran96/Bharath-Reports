"use client";

// New report page (VF2). Creates parent report + all result rows through the
// typed repository transaction.
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import PageHeader from "@/components/ui/PageHeader";
import LoadingState from "@/components/ui/LoadingState";
import ReportForm from "@/components/reports/ReportForm";
import { createReportWithResults } from "@/lib/data/reports";
import { getPerson } from "@/lib/data/persons";
import type { ResultRowDraft } from "@/components/reports/ResultRowsEditor";
import { describeError } from "@/lib/data/errors";
import { useTranslation } from "react-i18next";
import { IconFileText } from "@tabler/icons-react";

export default function NewReportPage() {
  const { t } = useTranslation(["reports", "common", "family"]);
  const router = useRouter();
  const params = useParams<{ personId: string }>();
  const personId = params.personId;
  const [personName, setPersonName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const p = await getPerson(personId).catch(() => null);
      if (!cancelled) setPersonName(p?.display_name ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [personId]);

  if (!personName) return <LoadingState message={t("common:loading")} />;

  return (
    <>
      <PageHeader title={t("reports:add")} subtitle={personName} icon={IconFileText} />
      <ReportForm
        submitLabel={t("reports:form.save")}
        submitting={busy}
        onSubmit={async (values, rows: ResultRowDraft[]) => {
          setBusy(true);
          try {
            const report = await createReportWithResults(
              {
                person_id: personId,
                title: values.title.trim(),
                report_date: values.report_date ? values.report_date.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
                lab_name: values.lab_name.trim() || null,
                notes: values.notes.trim() || null,
              },
              rows.map((r) => ({
                test_name: r.test_name.trim(),
                result_value: r.result_value.trim(),
                unit: r.unit.trim() || null,
                reference_range: r.reference_range.trim() || null,
                flag: r.flag || null,
                sort_order: rows.indexOf(r),
              }))
            );
            router.replace(`/people/${personId}/reports/${report.id}`);
          } catch (err) {
            const described = describeError(err);
            router.replace(`/people/${personId}?error=${encodeURIComponent(described.key)}`);
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}
