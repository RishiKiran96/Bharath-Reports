"use client";

// Browser-only record export (VF5/FHIR1). Medical data is assembled from the
// RLS-gated browser repositories and stays in memory until the user explicitly
// downloads or prints it. No Vercel route, Server Action, browser persistence,
// URL payload, analytics event, or external upload is involved.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Divider,
  Group,
  Paper,
  Select,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import {
  IconDownload,
  IconFileCode,
  IconFileTypeCsv,
  IconPrinter,
  IconShieldExclamation,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import PageHeader from "@/components/ui/PageHeader";
import LoadingState from "@/components/ui/LoadingState";
import { buildExportBundle, downloadText } from "@/lib/data/export";
import { listPersons } from "@/lib/data/persons";
import { describeError } from "@/lib/data/errors";
import {
  buildPrintHtml,
  toCsv,
  toJson,
  type ExportBundle,
} from "@/lib/domain/export";
import { buildFhirBundle } from "@/lib/fhir/export";
import type { Person } from "@/lib/domain/types";
import { isSupportedLanguage } from "@/lib/i18n/config";

type ExportFormat = "json" | "csv" | "print" | "fhir";

function printInTransientFrame(html: string, title: string): void {
  // srcdoc keeps the print document in-memory. Source fields have already been
  // HTML-escaped by buildPrintHtml; the iframe is removed after printing.
  const frame = document.createElement("iframe");
  frame.title = title;
  frame.setAttribute("aria-hidden", "true");
  // Keep the document same-origin only so the parent can invoke print, while
  // withholding scripts/forms/navigation. `allow-modals` permits print().
  frame.setAttribute("sandbox", "allow-same-origin allow-modals");
  frame.style.position = "fixed";
  frame.style.width = "1px";
  frame.style.height = "1px";
  frame.style.opacity = "0";
  frame.style.pointerEvents = "none";

  const cleanup = () => {
    window.clearTimeout(cleanupTimer);
    frame.remove();
  };

  frame.onload = () => {
    const printWindow = frame.contentWindow;
    if (!printWindow) {
      cleanup();
      return;
    }
    printWindow.addEventListener("afterprint", cleanup, { once: true });
    printWindow.focus();
    printWindow.print();
  };
  document.body.appendChild(frame);
  frame.srcdoc = html;
  // Browser implementations that do not fire afterprint still remove the
  // transient frame. Ten minutes avoids closing a deliberately open print
  // dialog while keeping the in-memory document short-lived.
  const cleanupTimer = window.setTimeout(cleanup, 600_000);
}

export default function ExportPage() {
  const { t, i18n } = useTranslation(["export", "common"]);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [includeReports, setIncludeReports] = useState(true);
  const [includeSummary, setIncludeSummary] = useState(true);
  const [includeFhir, setIncludeFhir] = useState(false);
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const accessiblePeople = await listPersons();
        if (!cancelled) setPeople(accessiblePeople);
      } catch (err) {
        if (!cancelled) setError(t(describeError(err).key));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  const personOptions = useMemo(
    () => [
      { value: "", label: t("allPeople") },
      ...people.map((person) => ({
        value: person.id,
        label: `${person.display_name} · ${person.relationship}`,
      })),
    ],
    [people, t]
  );

  const prepareBundle = useCallback(async (): Promise<ExportBundle | null> => {
    const bundle = await buildExportBundle({
      personId: selectedPersonId || undefined,
      includeReports,
      includeSummary,
      includeFHIR: includeFhir,
    });
    if (bundle.persons.length === 0) {
      setError(t("noPeople"));
      return null;
    }
    return bundle;
  }, [includeFhir, includeReports, includeSummary, selectedPersonId, t]);

  const handleExport = useCallback(
    async (format: ExportFormat) => {
      setBusy(format);
      setError(null);
      try {
        const bundle = await prepareBundle();
        if (!bundle) return;

        if (format === "json") {
          const file = toJson(bundle);
          downloadText(file.filename, file.content, "application/json");
        } else if (format === "csv") {
          const file = toCsv(bundle);
          downloadText(file.filename, file.content, "text/csv;charset=utf-8");
        } else if (format === "fhir") {
          const file = {
            filename: "bharath-reports-fhir-r4.json",
            content: JSON.stringify(buildFhirBundle(bundle), null, 2),
          };
          downloadText(file.filename, file.content, "application/fhir+json");
        } else {
          const language = isSupportedLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : "en";
          printInTransientFrame(buildPrintHtml(bundle, language), t("printFrameTitle"));
        }
      } catch (err) {
        // Do not surface provider/record details in UI errors.
        void err;
        setError(t("prepareError"));
      } finally {
        setBusy(null);
      }
    },
    [i18n.resolvedLanguage, prepareBundle, t]
  );

  if (loading) return <LoadingState message={t("common:loading")} />;

  return (
    <Stack gap="lg">
      <PageHeader title={t("title")} icon={IconDownload} />

      <Alert color="yellow" icon={<IconShieldExclamation size={18} />} title={t("sensitiveTitle")}>
        {t("sensitiveBody")}
      </Alert>

      {error && <Alert color="red">{error}</Alert>}

      <Paper withBorder p="lg" radius="xl">
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            {t("intro")}
          </Text>
          <Select
            label={t("personLabel")}
            value={selectedPersonId ?? ""}
            data={personOptions}
            onChange={(value) => setSelectedPersonId(value || null)}
            disabled={people.length === 0 || busy !== null}
            searchable={people.length > 6}
          />

          <Divider />
          <Title order={4}>{t("optionsTitle")}</Title>
          <Checkbox
            checked={includeReports}
            onChange={(event) => setIncludeReports(event.currentTarget.checked)}
            label={t("reports")}
            disabled={busy !== null}
          />
          <Checkbox
            checked={includeSummary}
            onChange={(event) => setIncludeSummary(event.currentTarget.checked)}
            label={t("summary")}
            disabled={busy !== null}
          />
          <Checkbox
            checked={includeFhir}
            onChange={(event) => setIncludeFhir(event.currentTarget.checked)}
            label={t("fhir")}
            description={t("fhirHint")}
            disabled={busy !== null}
          />
        </Stack>
      </Paper>

      <Paper withBorder p="lg" radius="xl">
        <Stack gap="md">
          <Group justify="space-between" align="center">
            <Title order={4}>{t("formatsTitle")}</Title>
            <Badge variant="light" color="plum">
              {t("browserOnly")}
            </Badge>
          </Group>
          <Group grow align="stretch">
            <Button
              leftSection={<IconFileCode size={18} />}
              loading={busy === "json"}
              disabled={people.length === 0 || busy !== null}
              onClick={() => void handleExport("json")}
            >
              {t("json")}
            </Button>
            <Button
              leftSection={<IconFileTypeCsv size={18} />}
              variant="light"
              color="plum"
              loading={busy === "csv"}
              disabled={people.length === 0 || busy !== null}
              onClick={() => void handleExport("csv")}
            >
              {t("csv")}
            </Button>
          </Group>
          <Group grow align="stretch">
            <Button
              leftSection={<IconPrinter size={18} />}
              variant="default"
              loading={busy === "print"}
              disabled={people.length === 0 || busy !== null}
              onClick={() => void handleExport("print")}
            >
              {t("print")}
            </Button>
            <Button
              leftSection={<IconFileCode size={18} />}
              variant="light"
              color="teal"
              loading={busy === "fhir"}
              disabled={people.length === 0 || busy !== null || !includeFhir}
              onClick={() => void handleExport("fhir")}
            >
              {t("fhirDownload")}
            </Button>
          </Group>
        </Stack>
      </Paper>
    </Stack>
  );
}
