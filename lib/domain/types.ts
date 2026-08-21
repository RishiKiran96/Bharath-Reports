// Blue Arrow domain types — the single typed mirror of the Supabase schema
// used by browser code. Table and column names follow supabase/migrations
// (DB1 + ON1 + AU2); db/schema.ts remains the Drizzle drift-aid mirror.
//
// These types describe medical data but contain no server code: they are
// imported by client components only (enforced by the architecture tests).

export type Language = "en" | "te" | "kn";
export type Relationship = "self" | "spouse" | "parent" | "child" | "sibling" | "grandparent" | "other";
export type Sex = "male" | "female" | "other";
export type BloodGroup = "A+" | "A-" | "B+" | "B-" | "AB+" | "AB-" | "O+" | "O-";
export type FamilyRole = "owner" | "manager" | "member";
export type ResultFlag = "normal" | "high" | "low" | "abnormal";
export type ConsentType = "account" | "health_record_storage" | "guardian_declaration";
export type ConsentStatus = "granted" | "withdrawn";

export interface Profile {
  id: string;
  display_name: string;
  language: Language;
  onboarded_at: string | null;
  updated_at: string;
}

export interface Family {
  id: string;
  name: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface FamilyMembership {
  id: string;
  family_id: string;
  user_id: string;
  role: FamilyRole;
  display_name: string;
  created_at: string;
  updated_at: string;
}

export interface Person {
  id: string;
  family_id: string;
  display_name: string;
  relationship: Relationship;
  date_of_birth: string | null; // ISO date
  sex: Sex | null;
  blood_group: BloodGroup | null;
  user_id: string | null; // linked auth identity (set only by verified invite/onboarding)
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PersonAuthorization {
  id: string;
  person_id: string;
  authorized_user_id: string;
  granted_via: "invitation";
  granted_at: string;
  revoked_at: string | null;
}

export interface Report {
  id: string;
  person_id: string;
  report_date: string; // ISO date
  lab_name: string | null;
  title: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReportResult {
  id: string;
  report_id: string;
  test_name: string;
  result_value: string;
  unit: string | null;
  reference_range: string | null;
  flag: ResultFlag | null;
  sort_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Medication {
  id: string;
  person_id: string;
  name: string;
  dosage: string | null;
  frequency: string | null;
  started_on: string | null;
  ended_on: string | null;
  active: boolean;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Condition {
  id: string;
  person_id: string;
  name: string;
  diagnosed_on: string | null;
  status: "active" | "resolved";
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Allergy {
  id: string;
  person_id: string;
  allergen: string;
  reaction: string | null;
  severity: "mild" | "moderate" | "severe" | null;
  noted_on: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Consent {
  id: string;
  user_id: string;
  person_id: string | null;
  consent_type: ConsentType;
  consent_version: string;
  consent_text: string;
  status: ConsentStatus;
  recorded_by: string | null;
  recorded_at: string;
}

export interface ConsentVersion {
  version: string;
  consent_type: ConsentType;
  language: Language;
  published_at: string;
}

export interface DeletionRequest {
  id: string;
  user_id: string;
  status: "requested" | "processing" | "data_purged" | "cancelled" | "failed";
  created_at: string;
  updated_at: string;
}

export interface AuditEvent {
  id: string;
  occurred_at: string;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  family_id: string | null;
}

// ---------------------------------------------------------------------------
// Input payloads (client-insertable columns only; see grants in DB1 5/5).
// ---------------------------------------------------------------------------

export interface PersonInput {
  family_id: string;
  display_name: string;
  relationship: Relationship;
  date_of_birth?: string | null;
  sex?: Sex | null;
  blood_group?: BloodGroup | null;
}

export interface ReportInput {
  person_id: string;
  report_date: string;
  lab_name?: string | null;
  title: string;
  notes?: string | null;
}

export interface ReportResultInput {
  report_id: string;
  test_name: string;
  result_value: string;
  unit?: string | null;
  reference_range?: string | null;
  flag?: ResultFlag | null;
  sort_order?: number;
}

export interface MedicationInput {
  person_id: string;
  name: string;
  dosage?: string | null;
  frequency?: string | null;
  started_on?: string | null;
  ended_on?: string | null;
  active?: boolean;
  notes?: string | null;
}

export interface ConditionInput {
  person_id: string;
  name: string;
  diagnosed_on?: string | null;
  status?: "active" | "resolved";
  notes?: string | null;
}

export interface AllergyInput {
  person_id: string;
  allergen: string;
  reaction?: string | null;
  severity?: "mild" | "moderate" | "severe" | null;
  noted_on?: string | null;
  notes?: string | null;
}

export interface OnboardSelfInput {
  family_name: string;
  display_name: string;
  date_of_birth?: string | null;
  sex?: Sex | null;
  blood_group?: BloodGroup | null;
  language: Language;
  account_consent_version: string;
  account_consent_text: string;
  storage_consent_version: string;
  storage_consent_text: string;
}
