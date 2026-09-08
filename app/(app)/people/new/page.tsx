"use client";

// Add family member (VF1/VF4 foundation). Child creation requires the
// guardian attestation and records a versioned guardian declaration (ON1).
// Adult creation creates the profile only; granting the adult's records to
// the manager is the separate verified-invite approval flow (VF4).
//
// Person form adapted from afairgiant/MediKeep@0638d50 MantinePatientForm
// (Apache-2.0): name, DOB, sex, blood group fields only — no photo,
// practitioner, height/weight, or adapter uploads.
import { useEffect, useState } from "react";
import { useRouter, useSearchParams, useParams } from "next/navigation";
import {
  Card,
  Stack,
  Text,
  Button,
  Group,
  TextInput,
  Select,
  Checkbox,
  Alert,
  Container,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import { useTranslation } from "react-i18next";
import PageHeader from "@/components/ui/PageHeader";
import { createPerson } from "@/lib/data/persons";
import { listMyFamilies } from "@/lib/data/families";
import { recordGuardianDeclaration } from "@/lib/data/onboarding";
import { getConsentText } from "@/lib/domain/consent-texts";
import { describeError } from "@/lib/data/errors";
import { isSupportedLanguage } from "@/lib/i18n/config";
import type { BloodGroup, Relationship, Sex } from "@/lib/domain/types";

function relationshipOptions(t: (k: string) => string): { value: Relationship; label: string }[] {
  const values: Relationship[] = ["self", "spouse", "parent", "child", "sibling", "grandparent", "other"];
  return values.map((v) => ({ value: v, label: t(`relationship.${v}`) }));
}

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

export default function NewPersonPage() {
  const { t, i18n } = useTranslation(["family", "common"]);
  const router = useRouter();
  const params = useParams<{ familyId?: string }>();
  const searchParams = useSearchParams();
  const language = isSupportedLanguage(i18n.language) ? i18n.language : "en";

  const [familyId, setFamilyId] = useState<string | null>(params.familyId ?? null);
  const [isChildAttested, setIsChildAttested] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const form = useForm({
    initialValues: {
      display_name: "",
      relationship: (searchParams.get("relationship") as Relationship) || "other",
      date_of_birth: null as Date | null,
      sex: "" as Sex | "",
      blood_group: "" as BloodGroup | "",
      adultPhone: "",
    },
    validate: {
      display_name: (v: string) =>
        v.trim().length >= 2 && v.trim().length <= 120 ? null : t("family:form.nameInvalid"),
    },
  });

  const relationship = form.values.relationship;
  const isChild = relationship === "child";

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const families = await listMyFamilies();
        if (cancelled) return;
        if (families.length === 0) {
          router.replace("/onboarding");
          return;
        }
        setFamilyId(families[0].id);
      } catch {
        /* handled by AuthShell */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const submit = async () => {
    if (!familyId) return;
    setSubmitting(true);
    setError(null);
    try {
      const person = await createPerson({
        family_id: familyId,
        display_name: form.values.display_name.trim(),
        relationship,
        date_of_birth: form.values.date_of_birth
          ? form.values.date_of_birth.toISOString().slice(0, 10)
          : null,
        sex: form.values.sex || null,
        blood_group: form.values.blood_group || null,
      });

      if (isChild) {
        const guardianConsent = getConsentText("guardian_declaration", language);
        await recordGuardianDeclaration(person.id, {
          version: guardianConsent.version,
          text: guardianConsent.body,
        });
      }

      router.push(`/people/${person.id}`);
    } catch (err) {
      const described = describeError(err);
      setError(t(described.key === "errors.denied" ? "errors.denied" : described.key));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Container size={560}>
      <PageHeader title={t("addMember")} />
      <Card withBorder p="lg" radius="xl">
        <form
          onSubmit={form.onSubmit(() => {
            if (isChild && !isChildAttested) {
              setError(t("family:form.childConfirmLabel"));
              return;
            }
            void submit();
          })}
        >
          <Stack gap="md">
            <TextInput
              label={t("family:form.displayName")}
              required
              {...form.getInputProps("display_name")}
            />
            <Select
              label={t("family:form.relationship")}
              data={relationshipOptions(t)}
              {...form.getInputProps("relationship")}
            />
            <DateInput
              label={t("family:form.dateOfBirth")}
              valueFormat="DD MMM YYYY"
              clearable
              maxDate={new Date()}
              {...form.getInputProps("date_of_birth")}
            />
            <Group grow>
              <Select
                label={t("family:form.sex")}
                data={sexOptions(t)}
                {...form.getInputProps("sex")}
              />
              <Select
                label={t("family:form.bloodGroup")}
                data={bloodOptions(t)}
                searchable
                {...form.getInputProps("blood_group")}
              />
            </Group>

            {isChild && (
              <>
                <Alert color="plum" radius="lg">
                  <Text size="sm">{t("family:form.childNote")}</Text>
                </Alert>
                <Checkbox
                  checked={isChildAttested}
                  onChange={(e) => setIsChildAttested(e.currentTarget.checked)}
                  label={t("family:form.childConfirmLabel")}
                />
              </>
            )}

            {!isChild && relationship !== "self" && (
              <>
                <Alert color="teal" radius="lg">
                  <Text size="sm">{t("family:form.adultNote")}</Text>
                </Alert>
                <TextInput
                  label={t("family:form.adultPhone")}
                  description={t("family:form.adultPhoneHint")}
                  placeholder="+91 98765 43210"
                  inputMode="tel"
                  {...form.getInputProps("adultPhone")}
                />
              </>
            )}

            {error && <Alert color="red">{error}</Alert>}
            <Group justify="space-between">
              <Button variant="default" type="button" onClick={() => router.back()}>
                {t("common:actions.cancel")}
              </Button>
              <Button type="submit" loading={submitting}>
                {t("family:form.save")}
              </Button>
            </Group>
          </Stack>
        </form>
      </Card>
    </Container>
  );
}
