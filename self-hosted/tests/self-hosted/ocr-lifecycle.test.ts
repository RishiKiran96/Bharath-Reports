// Runtime tests for the OCR request lifecycle (R3): the client must thread
// an AbortSignal through POST /api/v1/ocr/extract and let cancellation pass
// through as DOMException (never a masked network error, never a stale
// write). Draft-confirmation rules live in the architecture scan (OcrCard
// source assertions) because .tsx/alias imports can't run under node:test.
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
  respond = () =>
    new Response(JSON.stringify({ report: null, rejected: true }), { status: 200 });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    lastUrl = String(input);
    lastInit = init ?? null;
    return respond();
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("ocrExtract posts base64 JSON same-origin, no-store", async () => {
  const client = new ApiClient();
  const out = await client.ocrExtract({ imageBase64: "aGVsbG8=", mimeType: "image/jpeg" });
  assert.equal(lastUrl, "/api/v1/ocr/extract");
  assert.equal(lastInit?.method, "POST");
  assert.equal(lastInit?.credentials, "same-origin");
  assert.equal(lastInit?.cache, "no-store");
  assert.deepEqual(JSON.parse(String(lastInit?.body)), {
    imageBase64: "aGVsbG8=",
    mimeType: "image/jpeg",
  });
  assert.deepEqual(out, { report: null, rejected: true });
});

test("ocrExtract forwards the caller's AbortSignal to fetch", async () => {
  const client = new ApiClient();
  const ac = new AbortController();
  await client.ocrExtract({ imageBase64: "aGVsbG8=", mimeType: "image/png" }, ac.signal);
  assert.equal(lastInit?.signal, ac.signal);
});

test("cancelled OCR surfaces AbortError (not a masked error, no stale write)", async () => {
  const client = new ApiClient();
  globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      signal?.addEventListener("abort", () =>
        reject(new DOMException("Aborted", "AbortError")),
      );
    });
  }) as unknown as typeof fetch;
  const ac = new AbortController();
  const pending = client.ocrExtract(
    { imageBase64: "aGVsbG8=", mimeType: "image/webp" },
    ac.signal,
  );
  // Logout/unmount/reset path: abort before the upstream reply arrives.
  ac.abort();
  await assert.rejects(pending, (e: unknown) => e instanceof DOMException);
  // And a pre-aborted signal never masks as ApiClientError either.
  const dead = new AbortController();
  dead.abort();
  await assert.rejects(
    client.ocrExtract({ imageBase64: "aGVsbG8=", mimeType: "image/webp" }, dead.signal),
    (e: unknown) => e instanceof DOMException && !(e instanceof ApiClientError),
  );
});
