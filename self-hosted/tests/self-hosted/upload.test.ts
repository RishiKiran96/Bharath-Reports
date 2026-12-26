// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { hasPdfSignature } from "../../lib/data/upload.ts";
test("PDF signature accepts the version suffix and rejects other or truncated headers", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);
  assert.equal(hasPdfSignature(bytes("%PDF-1.7")), true);
  assert.equal(hasPdfSignature(bytes("%PDF-2.0")), true);
  assert.equal(hasPdfSignature(bytes("%PDF")), false);
  assert.equal(hasPdfSignature(bytes("not a PDF")), false);
});
