// Onboarding + consents (ON1 wrappers).
import { getSupabaseBrowser } from "@/lib/supabase/browser";
import type {
  Consent,
  ConsentVersion,
  Language,
  OnboardSelfInput,
  Profile,
} from "@/lib/domain/types";
import { describeError } from "./errors";

export async function getMyProfile(): Promise<Profile | null> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase.from("profiles").select("*").maybeSingle();
  if (error) throw describeError(error);
  return (data as Profile | null) ?? null;
}

/** Safer profile update: target the own row explicitly by id (RLS enforces). */
export async function setMyLanguage(language: Language): Promise<void> {
  const supabase = getSupabaseBrowser();
  const me = await getMyProfile();
  if (!me) throw describeError({ code: "P0002", message: "profile missing" }, "not_found");
  const { error } = await supabase.from("profiles").update({ language }).eq("id", me.id);
  if (error) throw describeError(error);
}

/** Published consent texts for the current language (read-only catalogue). */
export async function listConsentVersions(language: Language): Promise<ConsentVersion[]> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("consent_versions")
    .select("*")
    .eq("language", language)
    .order("published_at", { ascending: false });
  if (error) throw describeError(error);
  return (data ?? []) as ConsentVersion[];
}

export interface ConsentTextPair {
  version: string;
  text: string;
}

/**
 * Privileged atomic onboarding (ON1): creates family + owner membership +
 * self person linked to the auth identity + both versioned consents, then
 * marks the profile onboarded. Returns the new person id.
 */
export async function onboardSelf(input: OnboardSelfInput): Promise<string> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase.rpc("app_onboard_self", {
    p_family_name: input.family_name,
    p_display_name: input.display_name,
    p_date_of_birth: input.date_of_birth ?? null,
    p_sex: input.sex ?? null,
    p_blood_group: input.blood_group ?? null,
    p_language: input.language,
    p_account_consent_version: input.account_consent_version,
    p_account_consent_text: input.account_consent_text,
    p_storage_consent_version: input.storage_consent_version,
    p_storage_consent_text: input.storage_consent_text,
  });
  if (error) throw describeError(error);
  return String(data);
}

/** Guardian declaration for a child person (versioned Blue Arrow text). */
export async function recordGuardianDeclaration(
  personId: string,
  consent: ConsentTextPair
): Promise<string> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase.rpc("app_record_guardian_declaration", {
    p_person_id: personId,
    p_consent_version: consent.version,
    p_consent_text: consent.text,
  });
  if (error) throw describeError(error);
  return String(data);
}

/** Append-only withdrawal: records a `withdrawn` row as consent evidence. */
export async function recordConsentWithdrawal(
  consentType: "account" | "health_record_storage",
  version: string,
  text: string
): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase.from("consents").insert({
    consent_type: consentType,
    consent_version: version,
    consent_text: text,
    status: "withdrawn",
    person_id: null,
  });
  if (error) throw describeError(error);
}

export async function listMyConsents(): Promise<Consent[]> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("consents")
    .select("*")
    .order("recorded_at", { ascending: false });
  if (error) throw describeError(error);
  return (data ?? []) as Consent[];
}
