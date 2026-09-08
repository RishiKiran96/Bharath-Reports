"use client";

// Onboarding wizard (UI1): language → consent → first self profile →
// privileged app_onboard_self bootstrap (ON1). Field model adapted from
// afairgiant/MediKeep@0638d50 (MantinePatientForm field choices, Apache-2.0)
// and HealthSamurai/phr@b2f88ca3 (intake-form flow, MIT); the consent texts,
// auth and bootstrap are Blue Arrow-native.
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Card,
  Stack,
  Title,
  Text,
  Button,
  Group,
  Stepper,
  TextInput,
  Select,
  Checkbox,
  Alert,
  Center,
  Container,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import { useTranslation } from "react-i18next";
import "@mantine/dates/styles.css";
import LanguageSwitcher from "@/components/ui/LanguageSwitcher";
import { getMyProfile, onboardSelf } from "@/lib/data/onboarding";
import { getSession } from "@/lib/data/auth";
import {
  getConsentText,
} from "@/lib/domain/consent-texts";
import {
  DEFAULT_LANGUAGE,
  isSupportedLanguage,
  type SupportedLanguage,
} from "@/lib/i18n/config";
import type { BloodGroup, Sex } from "@/lib/domain/types";
import { describeError } from "@/lib/data/errors";
import { BRAND } from "@/lib/theme";

function sexOptions(t: (k: string) => string): { value: Sex | ""; label: string }[] {
  return [
    { value: "", label: t("common:options.sexPreferNot") },
    { value: "female", label: t("common:options.sexFemale") },
    { value: "male", label: t("common:options.sexMale") },
    { value: "other", label: t("common:options.sexOther") },
  ];
}

function bloodOptions(t: (k: string) => string): { value: BloodGroup | ""; label: string }[] {
  return ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((v) => ({
    value: v as BloodGroup | "",
    label: v === "" ? t("common:options.unknown") : v,
  }));
}

interface SelfFormValues {
  display_name: string;
  family_name: string;
  date_of_birth: Date | null;
  sex: Sex | "";
  blood_group: BloodGroup | "";
}

export default function OnboardingPage() {
  const router = useRouter();
  const { t, i18n } = useTranslation(["common", "onboarding"]);
  const [step, setStep] = useState(0);
  const [language, setLanguage] = useState<SupportedLanguage>(DEFAULT_LANGUAGE);
  const [accountAccepted, setAccountAccepted] = useState(false);
  const [storageAccepted, setStorageAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const form = useForm<SelfFormValues>({
    initialValues: {
      display_name: "",
      family_name: "",
      date_of_birth: null,
      sex: "",
      blood_group: "",
    },
    validate: {
      display_name: (v) => (v.trim().length >= 2 && v.trim().length <= 120 ? null : t("onboarding:nameInvalid")),
      family_name: (v) => (v.trim().length >= 1 && v.trim().length <= 120 ? null : t("onboarding:familyNameInvalid")),
    },
  });

  useEffect(() => {
    void i18n.changeLanguage(language);
  }, [language, i18n]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const me = await getMyProfile().catch(() => null);
      if (cancelled) return;
      if (me?.onboarded_at) {
        router.replace("/dashboard");
        return;
      }
      if (me && isSupportedLanguage(me.language)) setLanguage(me.language);
      const session = await getSession().catch(() => null);
      if (cancelled) return;
      if (!session) router.replace("/login");
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const accountConsent = useMemo(() => getConsentText("account", language), [language]);
  const storageConsent = useMemo(() => getConsentText("health_record_storage", language), [language]);

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await onboardSelf({
        family_name: form.values.family_name.trim(),
        display_name: form.values.display_name.trim(),
        date_of_birth: form.values.date_of_birth
          ? form.values.date_of_birth.toISOString().slice(0, 10)
          : null,
        sex: form.values.sex || null,
        blood_group: form.values.blood_group || null,
        language,
        account_consent_version: accountConsent.version,
        account_consent_text: accountConsent.body,
        storage_consent_version: storageConsent.version,
        storage_consent_text: storageConsent.body,
      });
      router.replace("/dashboard");
    } catch (err) {
      const described = describeError(err);
      setError(t(described.key));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Container size={560} py="xl">
      <Stack gap="lg">
        <Group justify="space-between" align="center">
          <Title order={3}>{t("onboarding:title")}</Title>
          <LanguageSwitcher value={language} onChange={(v) => isSupportedLanguage(v) && setLanguage(v)} />
        </Group>

        <Stepper active={step} onStepClick={setStep} allowNextStepsSelect={false} radius="lg">
          <Stepper.Step label={t("onboarding:stepLanguage")} />
          <Stepper.Step label={t("onboarding:stepConsent")} />
          <Stepper.Step label={t("onboarding:stepProfile")} />
        </Stepper>

        {step === 0 && (
          <Card withBorder radius="xl" p="lg" style={{ backgroundColor: BRAND.background }}>
            <Stack gap="md">
              <Text size="sm" c="dimmed">
                {t("onboarding:languageHelp")}
              </Text>
              <Center>
                <LanguageSwitcher size="lg" value={language} onChange={(v) => isSupportedLanguage(v) && setLanguage(v)} />
              </Center>
              <Button onClick={() => setStep(1)}>{t("common:actions.next")}</Button>
            </Stack>
          </Card>
        )}

        {step === 1 && (
          <Stack gap="md">
            <Card withBorder radius="xl" p="lg" style={{ backgroundColor: BRAND.background }}>
              <Stack gap="xs">
                <Title order={5}>{accountConsent.title}</Title>
                <Text size="sm">{accountConsent.body}</Text>
                <Checkbox
                  checked={accountAccepted}
                  onChange={(e) => setAccountAccepted(e.currentTarget.checked)}
                  label={t("onboarding:acceptLabel")}
                />
              </Stack>
            </Card>
            <Card withBorder radius="xl" p="lg" style={{ backgroundColor: BRAND.background }}>
              <Stack gap="xs">
                <Title order={5}>{storageConsent.title}</Title>
                <Text size="sm">{storageConsent.body}</Text>
                <Checkbox
                  checked={storageAccepted}
                  onChange={(e) => setStorageAccepted(e.currentTarget.checked)}
                  label={t("onboarding:acceptLabel")}
                />
              </Stack>
            </Card>
            <Group justify="space-between">
              <Button variant="default" onClick={() => setStep(0)}>
                {t("common:actions.back")}
              </Button>
              <Button disabled={!accountAccepted || !storageAccepted} onClick={() => setStep(2)}>
                {t("common:actions.next")}
              </Button>
            </Group>
          </Stack>
        )}

        {step === 2 && (
          <Card withBorder radius="xl" p="lg" style={{ backgroundColor: BRAND.background }}>
            <form
              onSubmit={form.onSubmit(() => {
                void submit();
              })}
            >
              <Stack gap="md">
                <TextInput
                  label={t("onboarding:familyName")}
                  description={t("onboarding:familyNameHint")}
                  placeholder={t("onboarding:familyNamePlaceholder")}
                  {...form.getInputProps("family_name")}
                />
                <TextInput
                  label={t("onboarding:yourName")}
                  required
                  {...form.getInputProps("display_name")}
                />
                <DateInput
                  label={t("onboarding:dateOfBirth")}
                  valueFormat="DD MMM YYYY"
                  clearable
                  maxDate={new Date()}
                  {...form.getInputProps("date_of_birth")}
                />
                <Group grow>
                  <Select
                    label={t("onboarding:sex")}
                    data={sexOptions(t)}
                    {...form.getInputProps("sex")}
                  />
                  <Select
                    label={t("onboarding:bloodGroup")}
                    data={bloodOptions(t)}
                    searchable
                    {...form.getInputProps("blood_group")}
                  />
                </Group>
                <Text size="xs" c="dimmed">
                  {t("onboarding:profileNote")}
                </Text>
                {error && <Alert color="red">{error}</Alert>}
                <Group justify="space-between">
                  <Button variant="default" type="button" onClick={() => setStep(1)}>
                    {t("common:actions.back")}
                  </Button>
                  <Button type="submit" loading={submitting}>
                    {t("onboarding:finish")}
                  </Button>
                </Group>
              </Stack>
            </form>
          </Card>
        )}
      </Stack>
    </Container>
  );
}
