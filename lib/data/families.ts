// Families, memberships, invitations, and authorization RPC wrappers.
// All mutations below map 1:1 to the reviewed SECURITY DEFINER RPCs in
// supabase/migrations (DB1 2/5). Client table DML is deliberately impossible
// for privilege rows — these wrappers are the only browser paths.
import { getSupabaseBrowser } from "@/lib/supabase/browser";
import type { Family, FamilyMembership, PersonAuthorization } from "@/lib/domain/types";
import { describeError, type AppError } from "./errors";

export type InviteRole = "member" | "manager";

export async function listMyMemberships(): Promise<FamilyMembership[]> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("family_memberships")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw describeError(error);
  return (data ?? []) as FamilyMembership[];
}

export async function listMyFamilies(): Promise<Family[]> {
  const supabase = getSupabaseBrowser();
  const memberships = await listMyMemberships();
  if (memberships.length === 0) return [];
  const ids = memberships.map((m) => m.family_id);
  const { data, error } = await supabase.from("families").select("*").in("id", ids);
  if (error) throw describeError(error);
  return (data ?? []) as Family[];
}

export async function listFamilyMembers(familyId: string): Promise<FamilyMembership[]> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("family_memberships")
    .select("*")
    .eq("family_id", familyId)
    .order("created_at", { ascending: true });
  if (error) throw describeError(error);
  return (data ?? []) as FamilyMembership[];
}

export async function renameFamily(familyId: string, name: string): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase.from("families").update({ name }).eq("id", familyId);
  if (error) throw describeError(error);
}

export async function inviteMember(
  familyId: string,
  phoneE164: string,
  role: InviteRole = "member",
  displayName = "",
  personId: string | null = null
): Promise<string> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase.rpc("app_invite_member", {
    p_family_id: familyId,
    p_phone_e164: phoneE164,
    p_role: role,
    p_display_name: displayName,
    p_person_id: personId,
  });
  if (error) throw describeError(error);
  // The opaque token is returned once to the authorized creator; it is never
  // readable from a table endpoint. Delivery to the invitee belongs to the
  // trusted non-Vercel SMS path (the hook/operator job), not the browser.
  return String(data);
}

export async function acceptInvite(token: string): Promise<boolean> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase.rpc("app_accept_invite", { p_token: token });
  if (error) throw describeError(error);
  return Boolean(data);
}

export async function revokeInvite(token: string): Promise<boolean> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase.rpc("app_revoke_invite", { p_token: token });
  if (error) throw describeError(error);
  return Boolean(data);
}

export async function changeMemberRole(
  familyId: string,
  memberUserId: string,
  newRole: InviteRole
): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase.rpc("app_change_member_role", {
    p_family_id: familyId,
    p_member_user_id: memberUserId,
    p_new_role: newRole,
  });
  if (error) throw describeError(error);
}

export async function removeMember(familyId: string, memberUserId: string): Promise<boolean> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase.rpc("app_remove_member", {
    p_family_id: familyId,
    p_member_user_id: memberUserId,
  });
  if (error) throw describeError(error);
  return Boolean(data);
}

export async function revokePersonAuthorization(
  personId: string,
  authorizedUserId: string
): Promise<boolean> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase.rpc("app_revoke_person_authorization", {
    p_person_id: personId,
    p_authorized_user_id: authorizedUserId,
  });
  if (error) throw describeError(error);
  return Boolean(data);
}

export async function listPersonAuthorizations(personId: string): Promise<PersonAuthorization[]> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("person_authorizations")
    .select("*")
    .eq("person_id", personId);
  if (error) throw describeError(error);
  return (data ?? []) as PersonAuthorization[];
}

export async function deleteFamily(familyId: string): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase.rpc("app_delete_family", { p_family_id: familyId });
  if (error) throw describeError(error);
}

/** True when the current user may read the person (viewer predicate). */
export async function canViewPerson(personId: string): Promise<boolean> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase.rpc("app_is_person_viewer", { p_person_id: personId });
  if (error) throw describeError(error);
  return Boolean(data);
}

/** True when the current user may edit the person's records. */
export async function canManagePerson(personId: string): Promise<boolean> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase.rpc("app_is_person_manager", { p_person_id: personId });
  if (error) throw describeError(error);
  return Boolean(data);
}

export function invariantRole(
  memberships: FamilyMembership[],
  familyId: string
): FamilyMembership | undefined {
  return memberships.find((m) => m.family_id === familyId);
}

export type { AppError };
