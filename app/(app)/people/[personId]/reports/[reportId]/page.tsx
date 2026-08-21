"use client";

// Report detail + edit + delete (VF2).
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Stack,
  Group,
  Paper,
  Text,
  Badge,
  Button,
  ActionIcon,
  Modal,
  Alert,
  Divider,
} from "@mantine/core";
import { IconFileText, IconPencil, IconTrash } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import PageHeader from "@/components/ui/PageHeader";
import LoadingState from "@/components/ui/LoadingState";
import ReportForm from "@/components/reports/ReportForm";
import { formatDisplayDate } from "@/components/health/Timeline";
import {
  createResult,
  deleteReport,
  deleteResult,
  getReportWithResults,
  updateReport,
} from "@/lib/data/reports";
import { reportToFormValues, resultsToDrafts, type ReportResultDraft } from "@/lib/domain/report-form";
import { describeError } from "@/lib/data/errors";
import type { Report, ReportResult } from "@/lib/domain/types";

const FLAG_LABELS: Record<string, string> = {
  normal: "normal",
  high: "high",
  low: "low",
  abnormal: "abnormal",
};

export default function ReportDetailPage() {
  const { t } = useTranslation(["reports", "common", "family"]);
  const router = useRouter();
  const params = useParams<{ personId: string; reportId: string }>();
  const { personId, reportId } = params;

  const [report, setReport] = useState<(Report & { results: ReportResult[] }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await getReportWithResults(reportId);
      if (!data) {
        setNotFound(true);
      } else {
        setReport(data);
      }
    } catch (err) {
      const described = describeError(err);
      if (described.code === "denied" || described.code === "not_found") setNotFound(true);
      else setError(t(described.key));
    } finally {
      setLoading(false);
    }
  }, [reportId, t]);

  useEffect(() => {
    (async () => {
      await load();
    })();
  }, [load]);
  const handleDelete = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteReport(reportId);
      router.replace(`/people/${personId}`);
    } catch (err) {
      const described = describeError(err);
      setError(t(described.key));
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdate = async (values: { title: string; report_date: Date | null; lab_name: string; notes: string }, rows: ReportResultDraft[]) => {
    if (!report) return;
    try {
      const validRows = rows
        .filter((r) => r.test_name.trim() && r.result_value.trim())
        .map((r, i) => ({ ...r, order: i }));

      await updateReport(reportId, {
        person_id: personId,
        title: values.title.trim(),
        report_date: values.report_date ? values.report_date.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
        lab_name: values.lab_name.trim() || null,
        notes: values.notes.trim() || null,
      });

      // Deterministic small-N update: remove all rows then re-insert. A
      // future transaction RPC can make this atomic; scope is tiny for V1.
      await Promise.all((report.results ?? []).map((r) => deleteResult(r.id)));
      for (const r of validRows) {
        await createResult({
          report_id: reportId,
          test_name: r.test_name.trim(),
          result_value: r.result_value.trim(),
          unit: r.unit.trim() || null,
          reference_range: r.reference_range.trim() || null,
          flag: r.flag || null,
          sort_order: r.order,
        });
      }

      setEditing(false);
      await load();
    } catch (err) {
      const described = describeError(err);
      setError(t(described.key));
    }
  };

  if (loading) return <LoadingState message={t("common:loading")} />;

  if (notFound || !report) {
    return (
      <>
        <PageHeader title={t("reports:detail.title")} />
        <Alert color="red">{t("common:error.notFound")}</Alert>
      </>
    );
  }

  return (
    <Stack gap="lg">
      <PageHeader
        title={report.title}
        subtitle={formatDisplayDate(report.report_date)}
        icon={IconFileText}
        actions={
          <Group gap="xs">
            <Button
              variant="light"
              leftSection={<IconPencil size={16} />}
              onClick={() => setEditing((v) => !v)}
            >
              {t("common:actions.edit")}
            </Button>
            <ActionIcon color="red" variant="light" aria-label={t("common:actions.delete")} onClick={() => setConfirmDelete(true)}>
              <IconTrash size={18} />
            </ActionIcon>
          </Group>
        }
      />

      {editing ? (
        <ReportForm
          initial={reportToFormValues(report)}
          initialResults={resultsToDrafts(report.results)}
          submitLabel={t("common:actions.save")}
          submitting={busy}
          onSubmit={handleUpdate}
        />
      ) : (
        <>
          <Paper withBorder p="lg" radius="xl">
            <Stack gap="md">
              <Group gap="md">
                <Badge variant="light" color="plum">
                  {formatDisplayDate(report.report_date)}
                </Badge>
                {report.lab_name && (
                  <Text size="sm" c="dimmed">
                    {report.lab_name}
                  </Text>
                )}
              </Group>
              {report.notes && (
                <Text size="sm" c="dimmed" style={{ whiteSpace: "pre-wrap" }}>
                  {report.notes}
                </Text>
              )}
              <Divider />
              {report.results.length === 0 ? (
                <Text size="sm" c="dimmed">
                  {t("reports:card.noResults")}
                </Text>
              ) : (
                <Stack gap="xs">
                  {[...report.results].sort((a, b) => a.sort_order - b.sort_order).map((r) => (
                    <Group key={r.id} justify="space-between" wrap="nowrap" p="xs" style={{ borderRadius: 10, background: "var(--mantine-color-plum-1)" }}>
                      <Text size="sm" fw={500}>
                        {r.test_name}
                      </Text>
                      <Group gap="xs" wrap="nowrap">
                        <Text size="sm">{r.result_value} {r.unit}</Text>
                        {r.reference_range && (
                          <Text size="xs" c="dimmed">
                            ({r.reference_range})
                          </Text>
                        )}
                        {r.flag && (
                          <Badge size="xs" variant="light" color={r.flag === "high" || r.flag === "abnormal" ? "red" : r.flag === "low" ? "yellow" : "teal"}>
                            {t(`reports:flag.${FLAG_LABELS[r.flag]}`)}
                          </Badge>
                        )}
                      </Group>
                    </Group>
                  ))}
                </Stack>
              )}
            </Stack>
          </Paper>
        </>
      )}

      {error && <Alert color="red">{error}</Alert>}

      <Modal opened={confirmDelete} onClose={() => setConfirmDelete(false)} title={t("reports:detail.deleteTitle")} centered>
        <Stack gap="md">
          <Text size="sm">{t("reports:detail.deleteBody")}</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setConfirmDelete(false)}>
              {t("common:actions.cancel")}
            </Button>
            <Button color="red" loading={busy} onClick={() => void handleDelete()}>
              {t("common:actions.delete")}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
