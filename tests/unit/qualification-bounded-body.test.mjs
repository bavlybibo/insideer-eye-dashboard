import assert from "node:assert/strict";
import { test } from "node:test";

import { readBoundedBody, readBoundedJson } from "../../src/lib/api/bounded-body.ts";

test("bounded body rejects declared oversized content before reading", async () => {
  let pulls = 0;
  const stream = new ReadableStream({ pull(controller) { pulls += 1; controller.enqueue(new Uint8Array([1])); controller.close(); } });
  const request = new Request("https://example.test", { method: "POST", body: stream, duplex: "half", headers: { "content-length": "9999" } });
  const result = await readBoundedBody(request, 32);
  assert.equal(result.ok, false);
  // Web streams may pre-pull once when Request is constructed; the reader itself is never acquired on this path.
  assert.ok(pulls <= 1);
});

test("bounded body cancels chunked stream as soon as byte limit is exceeded", async () => {
  let cancelled = false;
  let produced = 0;
  const stream = new ReadableStream({
    pull(controller) { produced += 16; controller.enqueue(new Uint8Array(16)); },
    cancel() { cancelled = true; },
  });
  const request = new Request("https://example.test", { method: "POST", body: stream, duplex: "half" });
  const result = await readBoundedBody(request, 31);
  assert.equal(result.ok, false);
  assert.equal(cancelled, true);
  assert.ok(produced <= 32);
});

test("bounded JSON accepts multibyte UTF-8 by bytes and parses after decoding", async () => {
  const text = JSON.stringify({ message: "مرحبا" });
  const bytes = new TextEncoder().encode(text);
  const request = new Request("https://example.test", { method: "POST", body: bytes });
  const result = await readBoundedJson(request, bytes.byteLength);
  assert.deepEqual(result, { ok: true, data: { message: "مرحبا" } });
});

test("bounded JSON rejects invalid UTF-8", async () => {
  const request = new Request("https://example.test", { method: "POST", body: new Uint8Array([0xff,0xfe]) });
  const result = await readBoundedJson(request, 16);
  assert.equal(result.ok, false);
  assert.match(result.message, /UTF-8/);
});
