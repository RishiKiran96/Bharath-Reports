// Medications, conditions, allergies — generic health CRUD repositories.
import { getSupabaseBrowser } from "@/lib/supabase/browser";
import type {
  Allergy,
  AllergyInput,
  Condition,
  ConditionInput,
  Medication,
  MedicationInput,
} from "@/lib/domain/types";
import { describeError } from "./errors";

// --- Medications ------------------------------------------------------------

export async function listMedications(personId: string): Promise<Medication[]> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("medications")
    .select("*")
    .eq("person_id", personId)
    .order("started_on", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (error) throw describeError(error);
  return (data ?? []) as Medication[];
}

export async function createMedication(input: MedicationInput): Promise<Medication> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("medications")
    .insert({
      person_id: input.person_id,
      name: input.name,
      dosage: input.dosage ?? null,
      frequency: input.frequency ?? null,
      started_on: input.started_on ?? null,
      ended_on: input.ended_on ?? null,
      active: input.active ?? true,
      notes: input.notes ?? null,
    })
    .select()
    .single();
  if (error) throw describeError(error);
  return data as Medication;
}

export async function updateMedication(
  medicationId: string,
  input: Omit<MedicationInput, "person_id">
): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase
    .from("medications")
    .update({
      name: input.name,
      dosage: input.dosage ?? null,
      frequency: input.frequency ?? null,
      started_on: input.started_on ?? null,
      ended_on: input.ended_on ?? null,
      active: input.active ?? true,
      notes: input.notes ?? null,
    })
    .eq("id", medicationId);
  if (error) throw describeError(error);
}

export async function deleteMedication(medicationId: string): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase.from("medications").delete().eq("id", medicationId);
  if (error) throw describeError(error);
}

// --- Conditions -------------------------------------------------------------

export async function listConditions(personId: string): Promise<Condition[]> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("conditions")
    .select("*")
    .eq("person_id", personId)
    .order("created_at", { ascending: false });
  if (error) throw describeError(error);
  return (data ?? []) as Condition[];
}

export async function createCondition(input: ConditionInput): Promise<Condition> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("conditions")
    .insert({
      person_id: input.person_id,
      name: input.name,
      diagnosed_on: input.diagnosed_on ?? null,
      status: input.status ?? "active",
      notes: input.notes ?? null,
    })
    .select()
    .single();
  if (error) throw describeError(error);
  return data as Condition;
}

export async function updateCondition(
  conditionId: string,
  input: Omit<ConditionInput, "person_id">
): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase
    .from("conditions")
    .update({
      name: input.name,
      diagnosed_on: input.diagnosed_on ?? null,
      status: input.status ?? "active",
      notes: input.notes ?? null,
    })
    .eq("id", conditionId);
  if (error) throw describeError(error);
}

export async function deleteCondition(conditionId: string): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase.from("conditions").delete().eq("id", conditionId);
  if (error) throw describeError(error);
}

// --- Allergies --------------------------------------------------------------

export async function listAllergies(personId: string): Promise<Allergy[]> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("allergies")
    .select("*")
    .eq("person_id", personId)
    .order("created_at", { ascending: false });
  if (error) throw describeError(error);
  return (data ?? []) as Allergy[];
}

export async function createAllergy(input: AllergyInput): Promise<Allergy> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("allergies")
    .insert({
      person_id: input.person_id,
      allergen: input.allergen,
      reaction: input.reaction ?? null,
      severity: input.severity ?? null,
      noted_on: input.noted_on ?? null,
      notes: input.notes ?? null,
    })
    .select()
    .single();
  if (error) throw describeError(error);
  return data as Allergy;
}

export async function updateAllergy(
  allergyId: string,
  input: Omit<AllergyInput, "person_id">
): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase
    .from("allergies")
    .update({
      allergen: input.allergen,
      reaction: input.reaction ?? null,
      severity: input.severity ?? null,
      noted_on: input.noted_on ?? null,
      notes: input.notes ?? null,
    })
    .eq("id", allergyId);
  if (error) throw describeError(error);
}

export async function deleteAllergy(allergyId: string): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase.from("allergies").delete().eq("id", allergyId);
  if (error) throw describeError(error);
}
