#!/usr/bin/env node

// Local-only PostgREST/JWT integration probe. It reads ephemeral demo secrets
// from the running local containers, never prints them, and removes all
// synthetic fixtures in a finally block. It never connects to a linked project.

import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const config = readFileSync(new URL("../config.toml", import.meta.url), "utf8");
const projectId = config.match(/^project_id\s*=\s*"([^"]+)"/m)?.[1];
assert(projectId, "local project_id is missing");

const dbContainer = `supabase_db_${projectId}`;
const authContainer = `supabase_auth_${projectId}`;

function capture(command, args) {
  try {
    return execFileSync(command, args, {
      cwd: process.cwd(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    throw new Error(`local command failed: ${command}`);
  }
}

function supabaseStatusEnvironment() {
  if (process.platform === "win32") {
    return capture(process.env.ComSpec ?? "cmd.exe", [
      "/d",
      "/s",
      "/c",
      "npx --yes supabase@2.115.0 status -o env",
    ]);
  }
  return capture("npx", ["--yes", "supabase@2.115.0", "status", "-o", "env"]);
}

function containerEnvironment(name) {
  return capture("docker", [
    "inspect",
    "--format",
    "{{range .Config.Env}}{{println .}}{{end}}",
    name,
  ]);
}

function environmentValue(text, name) {
  const line = text.split(/\r?\n/).find((entry) => entry.startsWith(`${name}=`));
  assert(line, `${name} is unavailable in the local test stack`);
  return line.slice(name.length + 1).replace(/^"|"$/g, "");
}

function runSql(sql) {
  try {
    execFileSync(
      "docker",
      ["exec", dbContainer, "psql", "-X", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres", "-c", sql],
      { stdio: "ignore" },
    );
  } catch {
    throw new Error("local synthetic fixture SQL failed");
  }
}

function base64url(value) {
  return Buffer.from(value).toString("base64url");
}

function signJwt(secret, claims) {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64url(JSON.stringify(claims));
  const signature = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

async function apiRequest(apiUrl, apiKey, jwt, path, options = {}) {
  return fetch(`${apiUrl}${path}`, {
    method: options.method ?? "GET",
    headers: {
      apikey: apiKey,
      authorization: `Bearer ${jwt}`,
      ...(options.body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

const userA = "d1000000-0000-4000-8000-000000000001";
const userB = "d1000000-0000-4000-8000-000000000002";
const familyA = "d2000000-0000-4000-8000-000000000001";
const familyB = "d2000000-0000-4000-8000-000000000002";
const personA = "d3000000-0000-4000-8000-000000000001";
const personB = "d3000000-0000-4000-8000-000000000002";

const cleanupSql = `
  select set_config('app.allow_owner_removal', 'on', false);
  delete from public.families where id in ('${familyA}', '${familyB}');
  delete from auth.users where id in ('${userA}', '${userB}');
  select set_config('app.allow_owner_removal', '', false);
`;

try {
  const status = supabaseStatusEnvironment();
  const apiUrl = environmentValue(status, "API_URL");
  const apiKey = environmentValue(status, "ANON_KEY");
  const jwtSecret = environmentValue(containerEnvironment(authContainer), "GOTRUE_JWT_SECRET");

  runSql(cleanupSql);
  runSql(`
    insert into auth.users
      (instance_id, id, aud, role, phone, phone_confirmed_at,
       raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values
      ('00000000-0000-0000-0000-000000000000', '${userA}', 'authenticated', 'authenticated', '+916000000301', now(), '{"provider":"phone","providers":["phone"]}', '{}', now(), now()),
      ('00000000-0000-0000-0000-000000000000', '${userB}', 'authenticated', 'authenticated', '+916000000302', now(), '{"provider":"phone","providers":["phone"]}', '{}', now(), now());
    insert into public.families (id, name, created_by) values
      ('${familyA}', 'HTTP Family A', '${userA}'),
      ('${familyB}', 'HTTP Family B', '${userB}');
    insert into public.family_memberships (family_id, user_id, role) values
      ('${familyA}', '${userA}', 'owner'),
      ('${familyB}', '${userB}', 'owner');
    insert into public.persons (id, family_id, display_name, relationship, created_by) values
      ('${personA}', '${familyA}', 'HTTP A', 'self', '${userA}'),
      ('${personB}', '${familyB}', 'HTTP B', 'self', '${userB}');
  `);

  const now = Math.floor(Date.now() / 1000);
  const claims = (sub, phone, overrides = {}) => ({
    aud: "authenticated",
    exp: now + 600,
    iat: now,
    iss: `${apiUrl}/auth/v1`,
    sub,
    role: "authenticated",
    phone,
    aal: "aal1",
    is_anonymous: false,
    ...overrides,
  });
  const jwtA = signJwt(jwtSecret, claims(userA, "+916000000301"));
  const jwtB = signJwt(jwtSecret, claims(userB, "+916000000302"));

  const normal = await apiRequest(apiUrl, apiKey, jwtB, "/rest/v1/persons?select=id&order=id");
  assert.equal(normal.status, 200, "authenticated PostgREST request failed");
  assert.deepEqual(await normal.json(), [{ id: personB }], "PostgREST leaked a cross-family person");

  const anonymousJwt = signJwt(jwtSecret, claims(userB, "+916000000302", { is_anonymous: true }));
  const anonymous = await apiRequest(apiUrl, apiKey, anonymousJwt, "/rest/v1/persons?select=id");
  assert.equal(anonymous.status, 200, "anonymous-claim denial request failed unexpectedly");
  assert.deepEqual(await anonymous.json(), [], "anonymous JWT reached health rows");

  const wrongRoleJwt = signJwt(jwtSecret, claims(userB, "+916000000302", { role: "anon" }));
  const wrongRole = await apiRequest(apiUrl, apiKey, wrongRoleJwt, "/rest/v1/persons?select=id");
  assert([401, 403].includes(wrongRole.status), "wrong-role JWT was accepted");

  const invite = await apiRequest(apiUrl, apiKey, jwtA, "/rest/v1/rpc/app_invite_member", {
    method: "POST",
    body: {
      p_family_id: familyA,
      p_phone_e164: "+916000000302",
      p_role: "member",
      p_display_name: "HTTP B",
      p_person_id: null,
    },
  });
  assert.equal(invite.status, 200, "authorized invite RPC failed");
  const token = await invite.json();
  assert.match(token, /^[0-9a-f-]{36}$/i, "invite RPC did not return an opaque UUID token");

  const mismatchedPhoneJwt = signJwt(jwtSecret, claims(userB, "+916000000399"));
  const mismatch = await apiRequest(apiUrl, apiKey, mismatchedPhoneJwt, "/rest/v1/rpc/app_accept_invite", {
    method: "POST",
    body: { p_token: token },
  });
  assert([400, 401, 403].includes(mismatch.status), "mismatched signed phone accepted an invite");

  const accepted = await apiRequest(apiUrl, apiKey, jwtB, "/rest/v1/rpc/app_accept_invite", {
    method: "POST",
    body: { p_token: token },
  });
  assert.equal(accepted.status, 200, "matching signed phone could not accept invite");
  assert.equal(await accepted.json(), true, "matching invite did not report acceptance");

  const memberships = await apiRequest(
    apiUrl,
    apiKey,
    jwtB,
    `/rest/v1/family_memberships?select=family_id,role&family_id=eq.${familyA}`,
  );
  assert.equal(memberships.status, 200, "accepted membership could not be read");
  assert.deepEqual(await memberships.json(), [{ family_id: familyA, role: "member" }]);

  const replay = await apiRequest(apiUrl, apiKey, jwtB, "/rest/v1/rpc/app_accept_invite", {
    method: "POST",
    body: { p_token: token },
  });
  assert.equal(replay.status, 200, "invite replay probe failed unexpectedly");
  assert.equal(await replay.json(), false, "accepted token was replayable");

  console.log(">> OK — local PostgREST signed-claim and invitation probes passed.");
} finally {
  try {
    runSql(cleanupSql);
  } catch {
    // Preserve the primary failure; the fixed synthetic IDs make cleanup safely retryable.
  }
}
