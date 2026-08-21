// Supabase Auth "Send SMS" hook for Bharath Reports (AU2/AU3).
//
// Runs as a Supabase Edge Function with the service role — trusted, non-Vercel
// code. Responsibilities:
//
//   1. Allowlist gate: only +91 numbers in private.otp_allowlist may receive
//      OTP (checked server-side via public.app_otp_check_and_count).
//   2. Per-phone daily cap via the same RPC.
//   3. Kill switches: environment flag OTP_KILL_SWITCH=1 or the database
//      `enabled` flag aborts delivery. Fail closed.
//   4. Dev-only fixed-OTP path: logs the code instead of sending SMS, and
//      only when APP_ENV is not "production" AND dev_fixed_otp is enabled.
//   5. Delivery: MSG91 Send OTP API once DLT registration completes
//      (MSG91_AUTH_KEY + MSG91_TEMPLATE_ID + MSG91_SENDER, sender BHARPT).
//      Until then delivery is a no-op that still enforces 1–4.
//
// Blocking is silent and generic: Supabase Auth surfaces its own message to
// the caller; this function never distinguishes allowlist membership.
//
// Secrets (set via `supabase secrets set`, never in Git):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MSG91_AUTH_KEY,
//   MSG91_SENDER, MSG91_TEMPLATE_ID, OTP_KILL_SWITCH, APP_ENV

interface SmsHookPayload {
  user?: { id?: string; phone?: string };
  sms?: { otp?: string };
}

interface JsonResponse {
  status: number;
  body: Record<string, unknown>;
}

function json(status: number, body: Record<string, unknown>): JsonResponse {
  return { status, body };
}

// Generic abort: identical for every failure class (enumeration safety).
function abortGeneric(): JsonResponse {
  return json(500, { error: "sms_delivery_unavailable" });
}

function abortMalformed(): JsonResponse {
  return json(400, { error: "invalid_payload" });
}

async function rpcCheckAndCount(phone: string): Promise<string | null> {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    console.error("send-sms-hook: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing");
    return "config_error";
  }
  const res = await fetch(`${url}/rest/v1/rpc/app_otp_check_and_count`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
    body: JSON.stringify({ p_phone_e164: phone, p_daily_cap: 10 }),
  });
  if (!res.ok) {
    console.error(`send-sms-hook: allowlist RPC failed with ${res.status}`);
    return "config_error";
  }
  const text = await res.text();
  // PostgREST returns the scalar text; strip JSON quoting if present.
  if (!text) return null;
  const parsed = text.startsWith('"') ? JSON.parse(text) : text;
  return parsed === null ? null : String(parsed);
}

async function rpcFlagValue(flag: string): Promise<boolean> {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return false;
  const res = await fetch(`${url}/rest/v1/rpc/app_otp_flag_value`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
    body: JSON.stringify({ p_flag: flag }),
  });
  if (!res.ok) return false;
  const text = await res.text();
  return text === "true";
}

async function sendViaMsg91(phone: string, otp: string): Promise<boolean> {
  const authKey = Deno.env.get("MSG91_AUTH_KEY");
  const sender = Deno.env.get("MSG91_SENDER") ?? "BHARPT";
  const templateId = Deno.env.get("MSG91_TEMPLATE_ID");

  // DLT registration (H3) is a launch gate. Until MSG91 credentials exist,
  // delivery is intentionally a no-op: OTP cannot reach anyone, which is the
  // safe pre-launch posture.
  if (!authKey || !templateId) {
    console.log("send-sms-hook: MSG91 not configured; OTP delivery withheld");
    return false;
  }

  const res = await fetch(
    `https://control.msg91.com/api/v5/flow/`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        authkey: authKey,
      },
      body: JSON.stringify({
        template_id: templateId,
        sender,
        short_url: "0",
        recipients: [{ mobiles: phone, otp }],
      }),
    }
  );
  if (!res.ok) {
    console.error(`send-sms-hook: MSG91 error ${res.status}`);
    return false;
  }
  return true;
}

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ error: "method_not_allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json" },
      });
    }

    const payload = (await req.json()) as SmsHookPayload;
    const phone = payload.user?.phone;
    const otp = payload.sms?.otp;

    if (!phone || !/^\+91[6-9][0-9]{9}$/.test(phone)) {
      return new Response(JSON.stringify(abortMalformed().body), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (!otp || !/^\d{4,8}$/.test(otp)) {
      return new Response(JSON.stringify(abortMalformed().body), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Kill switch 1: environment flag (deploy-time, immediate).
    if (Deno.env.get("OTP_KILL_SWITCH") === "1") {
      return new Response(JSON.stringify(abortGeneric().body), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Allowlist + daily cap + database kill switch (one RPC, atomic count).
    const blockReason = await rpcCheckAndCount(phone);
    if (blockReason !== null) {
      if (blockReason === "daily_cap_exceeded") {
        console.log(`send-sms-hook: daily cap exceeded for a phone`);
      }
      // otp_disabled / config_error: identical generic abort.
      return new Response(JSON.stringify(abortGeneric().body), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Dev fixed-OTP path: only non-production, and only when the operator
    // explicitly enabled the dev_fixed_otp database flag (dual kill). Logs
    // the code to function logs instead of requiring SMS delivery.
    const appEnv = Deno.env.get("APP_ENV") ?? "development";
    if (appEnv !== "production" && (await rpcFlagValue("dev_fixed_otp"))) {
      console.log(`[DEV OTP] phone=${phone} otp=${otp}`);
      // Deliver via SMS only if MSG91 is configured; otherwise dev path is
      // console-only. Either way the hook reports success to Auth.
      await sendViaMsg91(phone, otp);
      return new Response(JSON.stringify({ sms: { message: `DEV-OTP ${otp}` } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Production: DLT-registered MSG91 flow only. If MSG91 is unavailable the
    // send is aborted — never fall back to an unregistered path (Gate B no-go).
    const sent = await sendViaMsg91(phone, otp);
    if (!sent) {
      return new Response(JSON.stringify(abortGeneric().body), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ sms: { message: "sent" } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("send-sms-hook: unexpected error", err instanceof Error ? err.message : String(err));
    return new Response(JSON.stringify(abortGeneric().body), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
