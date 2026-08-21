"use client";

// Report create/edit form (VF2/7.4). Adapted from MediKeep
// MantineLabResultForm (Apache-2.0): title, date, lab, notes, multi-row
// results — with the Blue Arrow report/report_result columns only. No file
// upload, OCR, LOINC catalog, practitioners, encounters, or interpretation.
import { useState } from "react";
import { Card, Stack, TextInput, Textarea, Button, Group, Alert } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import { useTranslation } from "react-i18next";
import ResultRowsEditor, { newRow, type ResultRowDraft } from "./ResultRowsEditor";
import { describeError, type AppError } from "@/lib/data/errors";

export interface ReportFormValues {
  title: string;
  report_date: Date | null;
  lab_name: string;
  notes: string;
}

export interface ReportFormProps {
  initial?: ReportFormValues | null;
  initialResults?: ResultRowDraft[];
  onSubmit: (values: ReportFormValues, rows: ResultRowDraft[]) => Promise<void>;
  submitting?: boolean;
  submitLabel: string;
}

export default function ReportForm({
  initial,
  initialResults,
  onSubmit,
  submitting = false,
  submitLabel,
}: ReportFormProps) {
  const { t } = useTranslation("reports");
  const [rows, setRows] = useState<ResultRowDraft[]>(() =>
    initialResults && initialResults.length > 0 ? initialResults : [newRow()]
  );
  const [error, setError] = useState<string | null>(null);

  const form = useForm<ReportFormValues>({
    initialValues: initial ?? { title: "", report_date: new Date(), lab_name: "", notes: "" },
    validate: {
      title: (v) => (v.trim().length >= 1 && v.trim().length <= 200 ? null : t("form.titleRequired")),
      report_date: (v) => (v ? null : t("form.date")),
    },
  });

  const handleSubmit = async (values: ReportFormValues) => {
    setError(null);
    const validRows = rows.filter((r) => r.test_name.trim() && r.result_value.trim());
    if (rows.some((r) => (r.test_name.trim() && !r.result_value.trim()) || (!r.test_name.trim() && r.result_value.trim()))) {
      setError(t("form.testNameRequired"));
      return;
    }
    try {
      await onSubmit(values, validRows);
    } catch (err) {
      const described: AppError = describeError(err);
      setError(t(described.key));
    }
  };

  return (
    <Card withBorder p="lg" radius="xl">
      <form onSubmit={form.onSubmit((v) => void handleSubmit(v))}>
        <Stack gap="md">
          <TextInput
            label={t("form.title")}
            description={t("form.titleHint")}
            required
            {...form.getInputProps("title")}
          />
          <Group grow>
            <DateInput
              label={t("form.date")}
              valueFormat="DD MMM YYYY"
              maxDate={new Date()}
              required
              {...form.getInputProps("report_date")}
            />
            <TextInput label={t("form.lab")} {...form.getInputProps("lab_name")} />
          </Group>
          <Textarea
            label={t("form.notes")}
            autosize
            minRows={2}
            maxRows={6}
            {...form.getInputProps("notes")}
          />
          <ResultRowsEditor rows={rows} onChange={setRows} />
          {error && <Alert color="red">{error}</Alert>}
          <Group justify="flex-end">
            <Button type="submit" loading={submitting}>
              {submitLabel}
            </Button>
          </Group>
        </Stack>
      </form>
    </Card>
  );
}
