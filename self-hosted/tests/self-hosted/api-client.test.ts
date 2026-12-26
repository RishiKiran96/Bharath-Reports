// SPDX-License-Identifier: AGPL-3.0-only
// Tests for the typed same-origin API client. Node's built-in test runner
// with native TypeScript type stripping (Node >= 22.13).
import assert from "node:assert/strict";
import { test, beforeEach, afterEach } from "node:test";
import { ApiClient, ApiClientError } from "../../lib/api/client.ts";

let lastInit: RequestInit | null = null;
let lastUrl: string | null = null;
let respond: () => Response = () => new Response("{}", { status: 200 });

const originalFetch = globalThis.fetch;

beforeEach(() => {
  lastInit = null;
  lastUrl = null;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    lastUrl = String(input);
    lastInit = init ?? null;
    return respond();
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("requests are same-origin, no-store, JSON content type on mutations", async () => {
  const client = new ApiClient();
  respond = () => new Response(JSON.stringify({ people: [] }), { status: 200 });
  await client.listPeople();
  assert.equal(lastUrl, "/api/v1/people");
  assert.equal(lastInit?.credentials, "same-origin");
  assert.equal(lastInit?.cache, "no-store");

  await client.requestOtp("+919000000001", "tok");
  assert.equal(lastUrl, "/api/v1/auth/otp/request");
  assert.equal((lastInit?.headers as Record<string, string>)["content-type"], "application/json");
  assert.deepEqual(JSON.parse(String(lastInit?.body)), { phone: "+919000000001", inviteToken: "tok" });
});

test("logout sends empty object body and parses 204 as undefined", async () => {
  const client = new ApiClient();
  respond = () => new Response(null, { status: 204 });
  const out = await client.logout();
  assert.equal(lastInit?.method, "POST");
  assert.equal(lastUrl, "/api/v1/auth/logout");
  assert.equal(out, undefined);
});

test("error envelope becomes ApiClientError with status and code", async () => {
  const client = new ApiClient();
  respond = () =>
    new Response(JSON.stringify({ error: { code: "no_session", message: "Sign in again." } }), {
      status: 401,
    });
  await assert.rejects(
    client.getSession(),
    (e: unknown) => e instanceof ApiClientError && e.status === 401 && e.code === "no_session",
  );
});

test("non-JSON error body falls back to a generic safe message", async () => {
  const client = new ApiClient();
  respond = () => new Response("gateway explosion", { status: 503 });
  await assert.rejects(
    client.getSession(),
    (e: unknown) => e instanceof ApiClientError && e.status === 503 && e.code === "http_503",
  );
});

test("network failure maps to a safe generic error, aborts pass through", async () => {
  const client = new ApiClient();
  globalThis.fetch = (async () => {
    throw new TypeError("fetch failed");
  }) as typeof fetch;
  await assert.rejects(
    client.getSession(),
    (e: unknown) => e instanceof ApiClientError && e.status === 0 && e.code === "network",
  );

  globalThis.fetch = (async () => {
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  }) as unknown as typeof fetch;
  const aborting = new ApiClient(() => {
    const c = new AbortController();
    c.abort();
    return c.signal;
  });
  await assert.rejects(aborting.getSession(), (e: unknown) => e instanceof DOMException);
});

test("signal getter is re-evaluated per request (controller swap cancels in-flight)", async () => {
  let active = new AbortController();
  const client = new ApiClient(() => active.signal);
  let calls = 0;
  globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
    ++calls;
    if (calls === 1) {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      });
    }
    // Every later request must carry a live (non-aborted) signal.
    if (init?.signal?.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
    assert.equal(calls === 2, true);
    return Promise.resolve(respond());
  }) as unknown as typeof fetch;
  const pending = client.getSession();
  // Back button / logout path: swap to a fresh controller, abort the old one.
  const stale = active;
  active = new AbortController();
  stale.abort();
  await assert.rejects(pending, (e: unknown) => e instanceof DOMException);
  // A subsequent request uses the NEW signal and proceeds normally.
  respond = () => new Response("{}", { status: 200 });
  await client.getSession();
});

test("paths with identifiers are URL-encoded", async () => {
  const client = new ApiClient();
  respond = () => new Response(null, { status: 204 });
  await client.deleteReport("p/1", "r/2");
  assert.equal(lastUrl, "/api/v1/people/p%2F1/reports/r%2F2");
  assert.equal(lastInit?.method, "DELETE");
});

test("putReport PUTs the full replace shape to /people/:id/reports/:rid", async () => {
  const client = new ApiClient();
  const payload = {
    title: "Complete Blood Count (CBC)",
    reportDate: "2026-09-06",
    labName: "SRL",
    notes: "fasting",
    results: [{ testName: "Hemoglobin", value: "14", unit: "g/dL", referenceRange: "13.5–17.5" }],
  };
  respond = () => new Response(JSON.stringify({ report: { id: "r1", personId: "p1", ...payload, createdAt: "now" } }), { status: 200 });
  const { report } = await client.putReport("p1", "r1", payload);
  assert.equal(lastUrl, "/api/v1/people/p1/reports/r1");
  assert.equal(lastInit?.method, "PUT");
  assert.equal(lastInit?.credentials, "same-origin");
  assert.equal(lastInit?.cache, "no-store");
  assert.equal((lastInit?.headers as Record<string, string>)["content-type"], "application/json");
  assert.deepEqual(JSON.parse(String(lastInit?.body)), payload);
  assert.equal(report.id, "r1");
});

test("family endpoints hit contract v1.1 paths and shapes", async () => {
  const client = new ApiClient();
  respond = () => new Response(JSON.stringify({ members: [], limit: 3 }), { status: 200 });
  await client.listFamily();
  assert.equal(lastUrl, "/api/v1/family");

  respond = () => new Response(JSON.stringify({ member: { userId: "u1", displayName: "Amma", linkedAt: "2026-09-06" } }), { status: 201 });
  await client.linkByCode("ABCD2345");
  assert.equal(lastUrl, "/api/v1/family/links/by-code");
  assert.equal(lastInit?.method, "POST");
  assert.deepEqual(JSON.parse(String(lastInit?.body)), { code: "ABCD2345" });

  respond = () => new Response(JSON.stringify({ accepted: true, challengeId: "c1" }), { status: 202 });
  await client.linkByPhone("+919000000001");
  assert.equal(lastUrl, "/api/v1/family/links/phone");
  assert.deepEqual(JSON.parse(String(lastInit?.body)), { phone: "+919000000001" });

  respond = () => new Response("{}", { status: 201 });
  await client.verifyFamilyLink("c1", "123456", "Amma");
  assert.equal(lastUrl, "/api/v1/family/links/verify");
  assert.deepEqual(JSON.parse(String(lastInit?.body)), { challengeId: "c1", code: "123456", displayName: "Amma" });

  respond = () => new Response(null, { status: 204 });
  await client.unlinkFamily("u/1");
  assert.equal(lastUrl, "/api/v1/family/links/u%2F1");
  assert.equal(lastInit?.method, "DELETE");
});

test("getSession returns memberCode (contract v1.1 extended shape)", async () => {
  const client = new ApiClient();
  respond = () => new Response(JSON.stringify({ user: { id: "u1" }, memberCode: "ABCD2345" }), { status: 200 });
  const s = await client.getSession();
  assert.equal(s.memberCode, "ABCD2345");
  assert.equal(lastUrl, "/api/v1/session");
});
