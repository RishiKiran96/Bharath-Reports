"use client";

// Browser-only support surfaces (VF6). These messages are intentionally kept
// separate from medical-record workflows. The client writes through RLS-gated
// browser repositories only; no Vercel route or server action receives them.
import { useState } from "react";
import {
  Alert,
  Button,
  Divider,
  Group,
  Paper,
  Select,
  Stack,
  Text,
  Textarea,
  Title,
} from "@mantine/core";
import { IconHelpCircle, IconMessageCircle, IconShieldExclamation } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import PageHeader from "@/components/ui/PageHeader";
import { submitFeedback, submitHelpRequest } from "@/lib/data/account";

type FeedbackCategory = "bug" | "suggestion" | "praise" | "complaint" | "other";
type ContactChannel = "phone" | "email" | "in_app";

export default function HelpPage() {
  const { t } = useTranslation(["help", "common"]);
  const [feedbackCategory, setFeedbackCategory] = useState<FeedbackCategory>("bug");
  const [feedbackBody, setFeedbackBody] = useState("");
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [helpTopic, setHelpTopic] = useState("signIn");
  const [helpDetails, setHelpDetails] = useState("");
  const [contactChannel, setContactChannel] = useState<ContactChannel>("in_app");
  const [helpBusy, setHelpBusy] = useState(false);
  const [helpSent, setHelpSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const feedbackCategories = (Object.keys({
    bug: true,
    suggestion: true,
    praise: true,
    complaint: true,
    other: true,
  }) as FeedbackCategory[]).map((value) => ({ value, label: t(`categories.${value}`) }));

  const helpTopics = ["signIn", "family", "records", "deletion", "other"].map((value) => ({
    value,
    label: t(`topics.${value}`),
  }));

  const contactChannels = (["in_app", "email", "phone"] as ContactChannel[]).map((value) => ({
    value,
    label: t(`channels.${value}`),
  }));

  const sendFeedback = async () => {
    const body = feedbackBody.trim();
    if (body.length < 3) return;
    setFeedbackBusy(true);
    setFeedbackSent(false);
    setError(null);
    try {
      await submitFeedback(feedbackCategory, body);
      setFeedbackBody("");
      setFeedbackSent(true);
    } catch {
      setError(t("submitError"));
    } finally {
      setFeedbackBusy(false);
    }
  };

  const sendHelpRequest = async () => {
    const details = helpDetails.trim();
    if (details.length < 3) return;
    setHelpBusy(true);
    setHelpSent(false);
    setError(null);
    try {
      await submitHelpRequest(helpTopic, details, contactChannel);
      setHelpDetails("");
      setHelpSent(true);
    } catch {
      setError(t("submitError"));
    } finally {
      setHelpBusy(false);
    }
  };

  return (
    <Stack gap="lg">
      <PageHeader title={t("title")} icon={IconHelpCircle} />

      <Text size="sm" c="dimmed">
        {t("intro")}
      </Text>
      <Alert color="yellow" icon={<IconShieldExclamation size={18} />} title={t("privacyTitle")}>
        {t("privacyBody")}
      </Alert>
      {error && <Alert color="red">{error}</Alert>}

      <Paper withBorder p="lg" radius="xl">
        <Stack gap="md">
          <Group gap="sm">
            <IconMessageCircle size={20} />
            <Title order={4}>{t("feedbackTitle")}</Title>
          </Group>
          <Select
            label={t("feedbackCategory")}
            value={feedbackCategory}
            data={feedbackCategories}
            onChange={(value) => setFeedbackCategory((value as FeedbackCategory) ?? "bug")}
            disabled={feedbackBusy}
          />
          <Textarea
            label={t("feedbackMessage")}
            placeholder={t("feedbackPlaceholder")}
            value={feedbackBody}
            onChange={(event) => setFeedbackBody(event.currentTarget.value)}
            minRows={4}
            maxLength={2000}
            required
            disabled={feedbackBusy}
          />
          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              {feedbackBody.length}/2000
            </Text>
            <Button
              loading={feedbackBusy}
              disabled={feedbackBody.trim().length < 3}
              onClick={() => void sendFeedback()}
            >
              {t("feedbackSubmit")}
            </Button>
          </Group>
          {feedbackSent && <Alert color="teal">{t("feedbackSent")}</Alert>}
        </Stack>
      </Paper>

      <Divider />

      <Paper withBorder p="lg" radius="xl">
        <Stack gap="md">
          <Title order={4}>{t("helpTitle")}</Title>
          <Select
            label={t("helpTopic")}
            value={helpTopic}
            data={helpTopics}
            onChange={(value) => setHelpTopic(value ?? "signIn")}
            disabled={helpBusy}
          />
          <Select
            label={t("contactChannel")}
            value={contactChannel}
            data={contactChannels}
            onChange={(value) => setContactChannel((value as ContactChannel) ?? "in_app")}
            disabled={helpBusy}
          />
          <Textarea
            label={t("helpDetails")}
            placeholder={t("helpPlaceholder")}
            value={helpDetails}
            onChange={(event) => setHelpDetails(event.currentTarget.value)}
            minRows={4}
            maxLength={2000}
            required
            disabled={helpBusy}
          />
          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              {helpDetails.length}/2000
            </Text>
            <Button
              loading={helpBusy}
              disabled={helpDetails.trim().length < 3}
              onClick={() => void sendHelpRequest()}
            >
              {t("helpSubmit")}
            </Button>
          </Group>
          {helpSent && <Alert color="teal">{t("helpSent")}</Alert>}
        </Stack>
      </Paper>
    </Stack>
  );
}
