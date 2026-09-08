"use client";

// Multi-row result editor (VF2/7.4). The row-editor pattern is adapted from
// afairgiant/MediKeep@0638d50 (frontend/src/components/medical/labresults/
// InlineTestComponentEntry.tsx and TestComponentBulkEntry.tsx, Apache-2.0),
// scoped to the Blue Arrow `report_results` fields (test_name, result_value,
// unit, reference_range, flag) with no catalog/upload/interpretation.
import { Stack, Group, TextInput, Select, ActionIcon, Button, Text, Box } from "@mantine/core";
import { IconPlus, IconTrash, IconGripVertical } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { ResultFlag } from "@/lib/domain/types";

export interface ResultRowDraft {
  key: string;
  test_name: string;
  result_value: string;
  unit: string;
  reference_range: string;
  flag: "" | ResultFlag;
}

export function flagOptions(t: (k: string) => string): { value: "" | ResultFlag; label: string }[] {
  return [
    { value: "", label: t("form.noFlag") },
    { value: "normal", label: t("flag.normal") },
    { value: "high", label: t("flag.high") },
    { value: "low", label: t("flag.low") },
    { value: "abnormal", label: t("flag.abnormal") },
  ];
}

let rowKeyCounter = 0;
export function newRow(): ResultRowDraft {
  return { key: `row-${++rowKeyCounter}`, test_name: "", result_value: "", unit: "", reference_range: "", flag: "" };
}

export interface ResultRowsEditorProps {
  rows: ResultRowDraft[];
  onChange: (rows: ResultRowDraft[]) => void;
}

export default function ResultRowsEditor({ rows, onChange }: ResultRowsEditorProps) {
  const { t } = useTranslation("reports");

  const update = (key: string, patch: Partial<ResultRowDraft>) => {
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const remove = (key: string) => onChange(rows.filter((r) => r.key !== key));
  const add = () => onChange([...rows, newRow()]);

  return (
    <Stack gap="sm">
      <Group justify="space-between" align="center">
        <Box>
          <Text fw={600} size="sm">
            {t("form.resultListTitle")}
          </Text>
          <Text size="xs" c="dimmed">
            {t("form.resultListHint")}
          </Text>
        </Box>
        <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={add}>
          {t("form.addResult")}
        </Button>
      </Group>

      {rows.map((row, index) => (
        <Stack key={row.key} gap="xs" style={{ border: "1px solid var(--mantine-color-plum-2)", borderRadius: 12, padding: 12 }}>
          <Group wrap="nowrap" align="flex-start">
            <Box pt={8} c="dimmed">
              <IconGripVertical size={16} />
            </Box>
            <Stack gap="xs" style={{ flex: 1 }}>
              <Group grow>
                <TextInput
                  label={index === 0 ? t("form.testName") : undefined}
                  aria-label={t("form.testName")}
                  value={row.test_name}
                  onChange={(e) => update(row.key, { test_name: e.currentTarget.value })}
                />
                <TextInput
                  label={index === 0 ? t("form.resultValue") : undefined}
                  aria-label={t("form.resultValue")}
                  value={row.result_value}
                  onChange={(e) => update(row.key, { result_value: e.currentTarget.value })}
                />
              </Group>
              <Group grow>
                <TextInput
                  label={index === 0 ? t("form.unit") : undefined}
                  aria-label={t("form.unit")}
                  value={row.unit}
                  onChange={(e) => update(row.key, { unit: e.currentTarget.value })}
                />
                <TextInput
                  label={index === 0 ? t("form.referenceRange") : undefined}
                  aria-label={t("form.referenceRange")}
                  value={row.reference_range}
                  onChange={(e) => update(row.key, { reference_range: e.currentTarget.value })}
                />
                <Select
                  label={index === 0 ? t("form.flag") : undefined}
                  aria-label={t("form.flag")}
                  data={flagOptions(t)}
                  value={row.flag}
                  clearable
                  onChange={(v) => update(row.key, { flag: (v as ResultFlag) ?? "" })}
                />
              </Group>
            </Stack>
            <ActionIcon
              color="red"
              variant="subtle"
              aria-label={t("form.removeResult")}
              onClick={() => remove(row.key)}
              mt={index === 0 ? 26 : undefined}
              style={{ marginTop: 26 }}
            >
              <IconTrash size={18} />
            </ActionIcon>
          </Group>
        </Stack>
      ))}

      {rows.length === 0 && (
        <Button variant="light" onClick={add} leftSection={<IconPlus size={14} />}>
          {t("form.addResult")}
        </Button>
      )}
    </Stack>
  );
}
