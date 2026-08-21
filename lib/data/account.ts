// Feedback, help requests, and the staged account-deletion lifecycle.
import { getSupabaseBrowser } from "@/lib/supabase/browser";
import type { DeletionRequest } from "@/lib/domain/types";
import { describeError } from "./errors";

export async function submitFeedback(category: "bug" | "suggestion" | "praise" | "complaint" | "other", body: string): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase.from("feedback").insert({ category, body });
  if (error) throw describeError(error);
}

export async function submitHelpRequest(
  topic: string,
  details: string,
  contactChannel: "phone" | "email" | "in_app" = "in_app"
): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { error } = await supabase.from("help_requests").insert({
    topic,
    details,
    contact_channel: contactChannel,
  });
  if (error) throw describeError(error);
}

export async function getDeletionStatus(): Promise<DeletionRequest | null> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase
    .from("deletion_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw describeError(error);
  return (data as DeletionRequest | null) ?? null;
}

/**
 * Request account deletion. User-context writes stop immediately; the staged
 * purge runs through the trusted non-Vercel job (DB1 deletion design). This
 * is a high-risk action: callers must enforce recent re-authentication (VF5).
 */
export async function requestAccountDeletion(): Promise<string> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase.rpc("app_request_account_deletion");
  if (error) throw describeError(error);
  return String(data);
}

export async function cancelAccountDeletion(): Promise<boolean> {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase.rpc("app_cancel_account_deletion");
  if (error) throw describeError(error);
  return Boolean(data);
}
