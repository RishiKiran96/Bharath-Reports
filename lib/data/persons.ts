// Person repository: client-insertable/updateable columns only (DB1 5/5
// grants). persons.user_id is never settable here — only the reviewed
// onboarding/invite RPCs link a person to an auth identity.
import { getSupabaseBrowser } from "@/lib/supabase/browser";
import type { Person, PersonInput } from "@/lib/domain/types";
import { describeError } from "./errors";

export async function listPersons(): Promise<Person[]> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("persons")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw describeError(error);
  return (data ?? []) as Person[];
}

export async function getPerson(personId: string): Promise<Person | null> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("persons")
    .select("*")
    .eq("id", personId)
    .maybeSingle();
  if (error) throw describeError(error);
  return (data as Person | null) ?? null;
}

export async function createPerson(input: PersonInput): Promise<Person> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("persons")
    .insert({
      family_id: input.family_id,
      display_name: input.display_name,
      relationship: input.relationship,
      date_of_birth: input.date_of_birth ?? null,
      sex: input.sex ?? null,
      blood_group: input.blood_group ?? null,
    })
    .select()
    .single();
  if (error) throw describeError(error);
  return data as Person;
}

export async function updatePerson(
  personId: string,
  input: Partial<Pick<PersonInput, "display_name" | "relationship" | "date_of_birth" | "sex" | "blood_group">>
): Promise<Person> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("persons")
    .update({
      display_name: input.display_name,
      relationship: input.relationship,
      date_of_birth: input.date_of_birth,
      sex: input.sex,
      blood_group: input.blood_group,
    })
    .eq("id", personId)
    .select()
    .single();
  if (error) throw describeError(error);
  return data as Person;
}

export async function deletePerson(personId: string): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase.from("persons").delete().eq("id", personId);
  if (error) throw describeError(error);
}

/** Age in years at `today` (ISO date input), or null when DOB is unknown. */
export function ageFromDob(dateOfBirth: string | null, today: Date = new Date()): number | null {
  if (!dateOfBirth) return null;
  const dob = new Date(`${dateOfBirth}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return null;
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age -= 1;
  return age < 0 ? null : age;
}

/** A person counts as an adult when their computed age is 18+. */
export function isAdultPerson(person: Person): boolean {
  const age = ageFromDob(person.date_of_birth);
  return age === null || age >= 18;
}
