// =============================================================================
// Drizzle typed mirror of supabase/migrations/20260820*_db1_*.sql (PostgreSQL)
//
// SQL migrations are the source of truth. This mirror is for typed server-side
// app code only; it intentionally cannot represent RLS, grants, triggers, Auth
// FKs, function ownership, or the private service-only trust boundary. It is
// compile-time metadata only and is not a server/database connection layer.
// =============================================================================

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgSchema,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdBy = () => uuid("created_by"); // FK to auth.users exists in SQL.
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const languageValues = ["en", "te", "kn"] as const;
export const familyRoleValues = ["owner", "manager", "member"] as const;
export const invitationRoleValues = ["member", "manager"] as const;
export const relationshipValues = [
  "self",
  "spouse",
  "parent",
  "child",
  "sibling",
  "grandparent",
  "other",
] as const;
export const sexValues = ["male", "female", "other"] as const;
export const bloodGroupValues = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export const resultFlagValues = ["normal", "high", "low", "abnormal"] as const;
export const conditionStatusValues = ["active", "resolved"] as const;
export const severityValues = ["mild", "moderate", "severe"] as const;
export const consentTypeValues = [
  "account",
  "health_record_storage",
  "guardian_declaration",
] as const;
export const consentStatusValues = ["granted", "withdrawn"] as const;
export const feedbackCategoryValues = ["bug", "suggestion", "praise", "complaint", "other"] as const;
export const contactChannelValues = ["phone", "email", "in_app"] as const;
export const deletionRequestStatusValues = [
  "requested",
  "processing",
  "data_purged",
  "cancelled",
  "failed",
] as const;

export type FamilyRole = (typeof familyRoleValues)[number];
export type Relationship = (typeof relationshipValues)[number];
export type DeletionRequestStatus = (typeof deletionRequestStatusValues)[number];

// -----------------------------------------------------------------------------
// Public user-context tables
// -----------------------------------------------------------------------------

/** 1:1 with auth.users.id; Auth trigger creates it in the SQL migration. */
export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id").primaryKey(),
    displayName: text("display_name").notNull().default(""),
    language: text("language", { enum: languageValues }).notNull().default("en"),
    // Null until a future explicit onboarding-completion flow records it.
    onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  () => [check("profiles_display_name_check", sql`char_length(display_name) <= 80`)],
);

export const families = pgTable(
  "families",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("families_name_check", sql`char_length(btrim(name)) between 1 and 120`),
    index("families_created_by_idx").on(t.createdBy),
  ],
);

export const familyMemberships = pgTable(
  "family_memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(), // FK to auth.users exists in SQL.
    role: text("role", { enum: familyRoleValues }).notNull().default("member"),
    displayName: text("display_name").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("family_memberships_family_id_user_id_key").on(t.familyId, t.userId),
    uniqueIndex("family_memberships_one_owner_idx").on(t.familyId).where(sql`role = 'owner'`),
    index("family_memberships_user_idx").on(t.userId),
    check("family_memberships_display_name_check", sql`char_length(display_name) <= 120`),
  ],
);

export const persons = pgTable(
  "persons",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    relationship: text("relationship", { enum: relationshipValues }).notNull(),
    dateOfBirth: date("date_of_birth", { mode: "string" }),
    sex: text("sex", { enum: sexValues }),
    bloodGroup: text("blood_group", { enum: bloodGroupValues }),
    /** Set only by the verified invite acceptance RPC, never client table DML.
     This is not versioned adult-consent evidence; see supabase/README.md. */
    userId: uuid("user_id"), // FK to auth.users exists in SQL.
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("persons_user_id_key").on(t.userId),
    uniqueIndex("persons_id_family_unique").on(t.id, t.familyId),
    uniqueIndex("persons_one_self_per_family_idx")
      .on(t.familyId)
      .where(sql`relationship = 'self'`),
    index("persons_family_idx").on(t.familyId),
    index("persons_user_idx").on(t.userId),
    check("persons_display_name_check", sql`char_length(btrim(display_name)) between 1 and 120`),
  ],
);

/** Short-lived, server-delivered token bound to canonical Auth phone E.164. */
export const familyInvitations = pgTable(
  "family_invitations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    token: uuid("token").defaultRandom().notNull(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id, { onDelete: "cascade" }),
    phoneE164: text("phone_e164").notNull(),
    role: text("role", { enum: invitationRoleValues }).notNull().default("member"),
    displayName: text("display_name").notNull().default(""),
    personId: uuid("person_id").references(() => persons.id, { onDelete: "cascade" }),
    createdBy: createdBy(),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true })
      .notNull()
      .default(sql`now() + interval '7 days'`),
  },
  (t) => [
    uniqueIndex("family_invitations_token_key").on(t.token),
    index("family_invitations_expiry_idx").on(t.expiresAt),
    uniqueIndex("family_invitations_one_target_idx")
      .on(t.personId)
      .where(sql`person_id is not null`),
    uniqueIndex("family_invitations_one_phone_target_idx").on(
      t.familyId,
      t.phoneE164,
      sql`coalesce(person_id, '00000000-0000-0000-0000-000000000000'::uuid)`,
    ),
    check("family_invitations_phone_e164_check", sql`phone_e164 ~ '^\\+91[6-9][0-9]{9}$'`),
    check("family_invitations_role_check", sql`role in ('member', 'manager')`),
    check("family_invitations_display_name_check", sql`char_length(display_name) <= 120`),
    check("family_invitations_expires_at_check", sql`expires_at > created_at`),
  ],
);

export const personAuthorizations = pgTable(
  "person_authorizations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    personId: uuid("person_id")
      .notNull()
      .references(() => persons.id, { onDelete: "cascade" }),
    authorizedUserId: uuid("authorized_user_id").notNull(), // FK to auth.users in SQL.
    grantedVia: text("granted_via", { enum: ["invitation"] }).notNull(),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("person_authorizations_person_id_authorized_user_id_key").on(
      t.personId,
      t.authorizedUserId,
    ),
    index("person_authorizations_active_user_idx")
      .on(t.authorizedUserId)
      .where(sql`revoked_at is null`),
    check("person_authorizations_granted_via_check", sql`granted_via = 'invitation'`),
    check("person_authorizations_check", sql`revoked_at is null or revoked_at >= granted_at`),
  ],
);

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    personId: uuid("person_id")
      .notNull()
      .references(() => persons.id, { onDelete: "cascade" }),
    reportDate: date("report_date", { mode: "string" }).notNull(),
    labName: text("lab_name"),
    title: text("title").notNull(),
    notes: text("notes"),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("reports_person_date_idx").on(t.personId, t.reportDate.desc()),
    check("reports_lab_name_check", sql`lab_name is null or char_length(btrim(lab_name)) between 1 and 120`),
    check("reports_title_check", sql`char_length(btrim(title)) between 1 and 200`),
    check("reports_notes_check", sql`notes is null or char_length(notes) <= 2000`),
  ],
);

export const reportResults = pgTable(
  "report_results",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reportId: uuid("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    testName: text("test_name").notNull(),
    resultValue: text("result_value").notNull(),
    unit: text("unit"),
    referenceRange: text("reference_range"),
    flag: text("flag", { enum: resultFlagValues }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("report_results_report_sort_idx").on(t.reportId, t.sortOrder),
    check("report_results_test_name_check", sql`char_length(btrim(test_name)) between 1 and 200`),
    check("report_results_result_value_check", sql`char_length(btrim(result_value)) between 1 and 100`),
    check("report_results_unit_check", sql`unit is null or char_length(unit) <= 50`),
    check("report_results_reference_range_check", sql`reference_range is null or char_length(reference_range) <= 100`),
    check("report_results_sort_order_check", sql`sort_order >= 0`),
  ],
);

export const medications = pgTable(
  "medications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    personId: uuid("person_id")
      .notNull()
      .references(() => persons.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    dosage: text("dosage"),
    frequency: text("frequency"),
    startedOn: date("started_on", { mode: "string" }),
    endedOn: date("ended_on", { mode: "string" }),
    active: boolean("active").notNull().default(true),
    notes: text("notes"),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("medications_person_active_idx").on(t.personId, t.active),
    check("medications_name_check", sql`char_length(btrim(name)) between 1 and 200`),
    check("medications_dosage_check", sql`dosage is null or char_length(dosage) <= 100`),
    check("medications_frequency_check", sql`frequency is null or char_length(frequency) <= 100`),
    check("medications_notes_check", sql`notes is null or char_length(notes) <= 2000`),
    check("medications_date_check", sql`ended_on is null or started_on is null or ended_on >= started_on`),
  ],
);

export const conditions = pgTable(
  "conditions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    personId: uuid("person_id")
      .notNull()
      .references(() => persons.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    diagnosedOn: date("diagnosed_on", { mode: "string" }),
    status: text("status", { enum: conditionStatusValues }).notNull().default("active"),
    notes: text("notes"),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("conditions_person_status_idx").on(t.personId, t.status),
    check("conditions_name_check", sql`char_length(btrim(name)) between 1 and 200`),
    check("conditions_notes_check", sql`notes is null or char_length(notes) <= 2000`),
  ],
);

export const allergies = pgTable(
  "allergies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    personId: uuid("person_id")
      .notNull()
      .references(() => persons.id, { onDelete: "cascade" }),
    allergen: text("allergen").notNull(),
    reaction: text("reaction"),
    severity: text("severity", { enum: severityValues }),
    notedOn: date("noted_on", { mode: "string" }),
    notes: text("notes"),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("allergies_person_idx").on(t.personId),
    check("allergies_allergen_check", sql`char_length(btrim(allergen)) between 1 and 200`),
    check("allergies_reaction_check", sql`reaction is null or char_length(reaction) <= 200`),
    check("allergies_notes_check", sql`notes is null or char_length(notes) <= 2000`),
  ],
);

export const consents = pgTable(
  "consents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").notNull(), // FK to auth.users exists in SQL.
    personId: uuid("person_id").references(() => persons.id, { onDelete: "cascade" }),
    consentType: text("consent_type", { enum: consentTypeValues }).notNull(),
    consentVersion: text("consent_version").notNull(),
    consentText: text("consent_text").notNull(),
    status: text("status", { enum: consentStatusValues }).notNull(),
    recordedBy: uuid("recorded_by"), // FK to auth.users exists in SQL.
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("consents_user_recorded_idx").on(t.userId, t.recordedAt),
    index("consents_person_recorded_idx").on(t.personId, t.recordedAt),
    check("consents_version_check", sql`char_length(btrim(consent_version)) between 1 and 40`),
    check("consents_text_check", sql`char_length(consent_text) between 1 and 5000`),
    check("consents_person_scope_check", sql`person_id is null or consent_type = 'guardian_declaration'`),
  ],
);

export const feedback = pgTable(
  "feedback",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").notNull(), // FK to auth.users exists in SQL.
    category: text("category", { enum: feedbackCategoryValues }).notNull(),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("feedback_user_created_idx").on(t.userId, t.createdAt),
    check("feedback_body_check", sql`char_length(btrim(body)) between 1 and 2000`),
  ],
);

export const helpRequests = pgTable(
  "help_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").notNull(), // FK to auth.users exists in SQL.
    topic: text("topic").notNull(),
    details: text("details").notNull(),
    contactChannel: text("contact_channel", { enum: contactChannelValues })
      .notNull()
      .default("in_app"),
    createdAt: createdAt(),
  },
  (t) => [
    index("help_requests_user_created_idx").on(t.userId, t.createdAt),
    check("help_requests_topic_check", sql`char_length(btrim(topic)) between 1 and 120`),
    check("help_requests_details_check", sql`char_length(btrim(details)) between 1 and 2000`),
  ],
);

export const deletionRequests = pgTable(
  "deletion_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").notNull(), // FK to auth.users exists in SQL.
    status: text("status", { enum: deletionRequestStatusValues }).notNull().default("requested"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("deletion_requests_one_active_user_idx")
      .on(t.userId)
      .where(sql`status in ('requested', 'processing', 'data_purged', 'failed')`),
    index("deletion_requests_pending_idx").on(t.createdAt).where(sql`status = 'requested'`),
  ],
);

/** Metadata only; there is deliberately no JSON or user-content payload. */
export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    actorUserId: uuid("actor_user_id"), // Soft auth.users reference.
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    familyId: uuid("family_id"), // Soft public.families reference.
  },
  (t) => [
    index("audit_events_family_occurred_idx").on(t.familyId, t.occurredAt.desc()),
    index("audit_events_actor_occurred_idx").on(t.actorUserId, t.occurredAt.desc()),
    index("audit_events_entity_idx").on(t.entityType, t.entityId),
    check("audit_events_action_check", sql`action in (
      'profiles.created', 'profiles.updated', 'profiles.deleted',
      'families.created', 'families.updated', 'families.deleted',
      'family_memberships.created', 'family_memberships.updated', 'family_memberships.deleted',
      'family_invitations.created', 'family_invitations.updated', 'family_invitations.deleted',
      'person_authorizations.created', 'person_authorizations.updated', 'person_authorizations.deleted',
      'persons.created', 'persons.updated', 'persons.deleted',
      'reports.created', 'reports.updated', 'reports.deleted',
      'report_results.created', 'report_results.updated', 'report_results.deleted',
      'medications.created', 'medications.updated', 'medications.deleted',
      'conditions.created', 'conditions.updated', 'conditions.deleted',
      'allergies.created', 'allergies.updated', 'allergies.deleted',
      'consents.created', 'consents.updated', 'consents.deleted',
      'feedback.created', 'feedback.updated', 'feedback.deleted',
      'help_requests.created', 'help_requests.updated', 'help_requests.deleted',
      'deletion_requests.created', 'deletion_requests.updated', 'deletion_requests.deleted',
      'contacts.created', 'contacts.updated', 'contacts.deleted',
      'marketing_consents.created', 'marketing_consents.updated', 'marketing_consents.deleted',
      'sms_messages.created', 'sms_messages.updated', 'sms_messages.deleted',
      'deletion.data_purged', 'deletion.auth_deleted', 'deletion.failed'
    )`),
    check("audit_events_entity_type_check", sql`char_length(entity_type) between 1 and 60`),
  ],
);

// -----------------------------------------------------------------------------
// private schema — service-only deletion proof; not PostgREST exposed
// -----------------------------------------------------------------------------

export const privateSchema = pgSchema("private");

export const deletedAccounts = privateSchema.table(
  "deleted_accounts",
  {
    userId: uuid("user_id").primaryKey(),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull(),
    dataPurgedAt: timestamp("data_purged_at", { withTimezone: true }).notNull().defaultNow(),
    authDeletedAt: timestamp("auth_deleted_at", { withTimezone: true }),
    ownedFamilyCount: integer("owned_family_count").notNull().default(0),
  },
  (t) => [
    index("deleted_accounts_pending_auth_idx")
      .on(t.dataPurgedAt)
      .where(sql`auth_deleted_at is null`),
    check("deleted_accounts_owned_family_count_check", sql`owned_family_count >= 0`),
    check(
      "deleted_accounts_auth_deleted_at_check",
      sql`auth_deleted_at is null or auth_deleted_at >= data_purged_at`,
    ),
  ],
);

// -----------------------------------------------------------------------------
// outreach schema — trusted server only; never import into a client bundle
// -----------------------------------------------------------------------------

export const outreachSchema = pgSchema("outreach");
export const outreachStatusValues = ["pending", "opted_in", "opted_out"] as const;
export const outreachChannelValues = ["sms", "whatsapp", "email"] as const;
export const smsDirectionValues = ["outbound", "inbound"] as const;
export const smsStatusValues = ["queued", "sent", "delivered", "failed"] as const;

export const outreachContacts = outreachSchema.table(
  "contacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    phoneE164: text("phone_e164").notNull(),
    source: text("source"),
    campaign: text("campaign"),
    status: text("status", { enum: outreachStatusValues }).notNull().default("pending"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("contacts_phone_e164_key").on(t.phoneE164),
    check("contacts_phone_e164_check", sql`phone_e164 ~ '^\\+91[6-9][0-9]{9}$'`),
    check("contacts_source_check", sql`source is null or char_length(source) <= 60`),
    check("contacts_campaign_check", sql`campaign is null or char_length(campaign) <= 60`),
  ],
);

export const marketingConsents = outreachSchema.table(
  "marketing_consents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => outreachContacts.id, { onDelete: "cascade" }),
    consentVersion: text("consent_version").notNull(),
    consentText: text("consent_text").notNull(),
    channel: text("channel", { enum: outreachChannelValues }).notNull(),
    status: text("status", { enum: consentStatusValues }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("marketing_consents_contact_recorded_idx").on(t.contactId, t.recordedAt),
    check("marketing_consents_version_check", sql`char_length(btrim(consent_version)) between 1 and 40`),
    check("marketing_consents_text_check", sql`char_length(consent_text) between 1 and 5000`),
  ],
);

export const smsMessages = outreachSchema.table(
  "sms_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => outreachContacts.id, { onDelete: "cascade" }),
    templateId: text("template_id"),
    direction: text("direction", { enum: smsDirectionValues }).notNull().default("outbound"),
    status: text("status", { enum: smsStatusValues }).notNull().default("queued"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    error: text("error"),
  },
  (t) => [
    index("sms_messages_contact_idx").on(t.contactId, t.sentAt),
    check("sms_messages_template_id_check", sql`template_id is null or char_length(template_id) <= 60`),
    check("sms_messages_error_check", sql`error is null or char_length(error) <= 500`),
  ],
);
