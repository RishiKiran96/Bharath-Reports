"use client";

// Generic health CRUD section (VF3).
//
// Adapted from HealthSamurai/phr@b2f88ca3 src/components/patient-chart/
// health-section.tsx and summary-section.tsx (MIT): one list-plus-form section
// per record kind. Field sets follow MediKeep medications/conditions/allergies
// forms (Apache-2.0), mapped to the Blue Arrow schema columns below.
import { useEffect, useState } from "react";
import {
  Stack,
  Group,
  Paper,
  Text,
  Badge,
  Button,
  ActionIcon,
  Modal,
  TextInput,
  Select,
  Checkbox,
  Textarea,
  Alert,
  Divider,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { IconPlus, IconPencil, IconTrash } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { describeError } from "@/lib/data/errors";
import { BRAND } from "@/lib/theme";

export interface CrudRecord {
  id: string;
  title: string;
  subtitle?: string;
  badge?: { label: string; color?: string };
  raw: Record<string, unknown>;
}

export interface CrudFieldConfig {
  key: string;
  label: string;
  type: "text" | "date" | "select" | "checkbox" | "textarea";
  required?: boolean;
  options?: { value: string; label: string }[];
}

export interface CrudSectionConfig {
  listTitle: string;
  addTitle: string;
  emptyLabel: string;
  fields: CrudFieldConfig[];
  toRecord: (row: unknown) => CrudRecord;
  toForm: (row: unknown | null) => Record<string, unknown>;
  fromForm: (values: Record<string, unknown>) => Record<string, unknown> | null;
  load: () => Promise<unknown[]>;
  /** Called with the fromForm payload (already cast to unknown). */
  create: (values: Record<string, unknown>) => Promise<unknown>;
  update: (id: string, values: Record<string, unknown>) => Promise<unknown>;
  remove: (id: string) => Promise<void>;
}

export default function CrudSection({ config }: { config: CrudSectionConfig }) {
  const { t } = useTranslation("common");
  const [items, setItems] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<unknown | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<unknown | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    try {
      const data = await config.load();
      setItems(data);
    } catch (err) {
      setError(t(describeError(err).key));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    (async () => {
      await load();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- config is stable per section
  }, []);

  const openCreate = () => {
    setEditing(null);
    setValues(config.toForm(null));
    setFormOpen(true);
  };

  const openEdit = (row: unknown) => {
    setEditing(row);
    setValues(config.toForm(row));
    setFormOpen(true);
  };

  const save = async () => {
    const payload = config.fromForm(values);
    if (payload === null) {
      setError(t("errors.invalidInput"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (editing) {
        await config.update(String((editing as { id: string }).id), payload);
      } else {
        await config.create(payload);
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(t(describeError(err).key));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: unknown) => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await config.remove(String((row as { id: string }).id));
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(t(describeError(err).key));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const setField = (key: string, value: unknown) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const records = items.map(config.toRecord);

  return (
    <Paper withBorder p="lg" radius="xl">
      <Group justify="space-between" mb="sm">
        <Text fw={600}>{config.listTitle}</Text>
        <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={openCreate}>
          {config.addTitle}
        </Button>
      </Group>
      <Divider mb="sm" />

      {error && <Alert color="red" mb="sm">{error}</Alert>}

      {loading ? (
        <Text size="sm" c="dimmed">
          {t("loading")}
        </Text>
      ) : records.length === 0 ? (
        <Text size="sm" c="dimmed">
          {config.emptyLabel}
        </Text>
      ) : (
        <Stack gap="xs">
          {records.map((rec) => (
            <Group key={rec.id} justify="space-between" wrap="nowrap" p="xs" style={{ borderRadius: 10, background: BRAND.surface }}>
              <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
                <Text size="sm" fw={500} c={BRAND.ink} truncate>
                  {rec.title}
                </Text>
                {rec.subtitle && (
                  <Text size="xs" c="dimmed" truncate>
                    {rec.subtitle}
                  </Text>
                )}
              </Stack>
              <Group gap="xs" wrap="nowrap">
                {rec.badge && (
                  <Badge size="xs" variant="light" color={(rec.badge.color as "plum" | "gray" | "red" | "teal" | "yellow") ?? "gray"}>
                    {rec.badge.label}
                  </Badge>
                )}
                <ActionIcon variant="subtle" color="plum" aria-label={t("actions.edit")} onClick={() => openEdit(rec.raw)}>
                  <IconPencil size={16} />
                </ActionIcon>
                <ActionIcon variant="subtle" color="red" aria-label={t("actions.delete")} onClick={() => setDeleteTarget(rec.raw)}>
                  <IconTrash size={16} />
                </ActionIcon>
              </Group>
            </Group>
          ))}
        </Stack>
      )}

      <Modal opened={formOpen} onClose={() => setFormOpen(false)} title={editing ? t("actions.edit") : config.addTitle} centered>
        <Stack gap="sm">
          {config.fields.map((field) => {
            const value = values[field.key] ?? "";
            const inputProps = {
              label: field.label,
              required: field.required,
            };
            switch (field.type) {
              case "date":
                return (
                  <DateInput
                    key={field.key}
                    {...inputProps}
                    value={(value as Date | null) ?? null}
                    onChange={(v) => setField(field.key, v)}
                  />
                );
              case "select":
                return (
                  <Select
                    key={field.key}
                    {...inputProps}
                    data={field.options ?? []}
                    value={(value as string) || null}
                    onChange={(v) => setField(field.key, v ?? "")}
                  />
                );
              case "checkbox":
                return (
                  <Checkbox
                    key={field.key}
                    label={field.label}
                    checked={Boolean(value)}
                    onChange={(e) => setField(field.key, e.currentTarget.checked)}
                  />
                );
              case "textarea":
                return (
                  <Textarea key={field.key} {...inputProps} value={(value as string) ?? ""} onChange={(e) => setField(field.key, e.currentTarget.value)} />
                );
              default:
                return (
                  <TextInput key={field.key} {...inputProps} value={(value as string) ?? ""} onChange={(e) => setField(field.key, e.currentTarget.value)} />
                );
            }
          })}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setFormOpen(false)}>
              {t("actions.cancel")}
            </Button>
            <Button loading={busy} onClick={() => void save()}>
              {t("actions.save")}
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal opened={deleteTarget !== null} onClose={() => setDeleteTarget(null)} title={t("confirm.deleteTitle")} centered>
        <Stack gap="md">
          <Text size="sm">{t("confirm.deleteBody")}</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setDeleteTarget(null)}>
              {t("actions.cancel")}
            </Button>
            <Button color="red" loading={deleting} onClick={() => void remove(deleteTarget)}>
              {t("actions.delete")}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Paper>
  );
}
