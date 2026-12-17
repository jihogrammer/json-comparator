// Tests for js/utils/base64.js (share-link encoding)
// Run: node --test
//
// Regression: encoding used String.fromCodePoint(...bytes), spreading the
// whole byte array as function arguments, so share links for JSON of a
// few hundred KB threw RangeError. Encoding/decoding is now chunked; the
// wire format stays standard base64 so existing links keep working.

import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeBase64, decodeBase64 } from "../js/utils/base64.js";

// Node's Buffer is the standard-base64 oracle for cross-checking output.
const oracle = (input) => Buffer.from(input, "utf8").toString("base64");

test("existing link format: known vectors encode and decode identically", () => {
  assert.equal(encodeBase64('{"name":"x"}'), "eyJuYW1lIjoieCJ9");
  assert.equal(decodeBase64("eyJuYW1lIjoieCJ9"), '{"name":"x"}');
  assert.equal(
    encodeBase64('{"tags":["a","b"],"name":"x"}'),
    "eyJ0YWdzIjpbImEiLCJiIl0sIm5hbWUiOiJ4In0=",
  );
  assert.equal(
    decodeBase64("eyJ0YWdzIjpbImEiLCJiIl0sIm5hbWUiOiJ4In0="),
    '{"tags":["a","b"],"name":"x"}',
  );
});

test("empty string and unicode round-trip", () => {
  assert.equal(encodeBase64(""), "");
  assert.equal(decodeBase64(""), "");
  assert.equal(encodeBase64("한글 😀 JSON"), "7ZWc6riAIPCfmIAgSlNPTg==");
  assert.equal(decodeBase64("7ZWc6riAIPCfmIAgSlNPTg=="), "한글 😀 JSON");
});

test("chunk boundaries match standard base64 exactly", () => {
  // Around the 32766-byte encode chunk (a multiple of 3): padding must
  // appear only at the very end, never between chunks.
  for (const length of [32765, 32766, 32767, 65532, 65533, 98300]) {
    const input = "x".repeat(length);
    assert.equal(encodeBase64(input), oracle(input), `length ${length}`);
    assert.equal(decodeBase64(oracle(input)), input, `length ${length}`);
  }
});

test("large JSON over 500KB round-trips (share-link crash regression)", () => {
  const input = JSON.stringify({ data: "x".repeat(600_000), name: "x" });
  assert.ok(new TextEncoder().encode(input).length > 512 * 1024);
  const encoded = encodeBase64(input);
  assert.equal(encoded, oracle(input));
  assert.equal(decodeBase64(encoded), input);
});

test("large unicode input round-trips", () => {
  // 100,000 * (3 + 3 + 4) bytes = 1,000,000 bytes of UTF-8.
  const input = "한글😀".repeat(100_000);
  assert.equal(new TextEncoder().encode(input).length, 1_000_000);
  const encoded = encodeBase64(input);
  assert.equal(encoded, oracle(input));
  assert.equal(decodeBase64(encoded), input);
});

test("decoding a large pre-existing link payload works", () => {
  const input = JSON.stringify({ items: Array.from({ length: 60_000 }, (_, i) => i) });
  assert.ok(input.length > 300_000);
  assert.equal(decodeBase64(oracle(input)), input);
});

test("invalid base64 still throws, including padding in the middle", () => {
  assert.throws(() => decodeBase64("####"));
  assert.throws(() => decodeBase64("YQ==YQ=="));
  assert.throws(() => decodeBase64("Y"));
});
