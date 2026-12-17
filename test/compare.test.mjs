// Boundary-case tests for js/utils/compare.js
// Run: node --test
//
// These tests pin the behavior of the comparator, including boundary
// cases around created/deleted array values and type changes.

import { test } from "node:test";
import assert from "node:assert/strict";
import { comparator, DiffType, ValueType } from "../js/utils/compare.js";

// Flatten a diff tree into "path:DIFFTYPE=value" lines for readable asserts.
const lines = (record, path = "") => {
  const here = record.key == null ? path : path ? `${path}.${record.key}` : record.key;
  if (Array.isArray(record.value)) {
    return record.value.flatMap((child) => lines(child, here));
  }
  return [`${here}:${record.diffType}=${JSON.stringify(record.value)}`];
};
const diff = (asis, tobe) => lines(comparator.compare(asis, tobe));

// --- key order -----------------------------------------------------------

test("key order only: every key is EXACTED and output is key-sorted", () => {
  assert.deepEqual(diff({ b: 2, a: 1 }, { a: 1, b: 2 }), [
    "a:EXACTED=1",
    "b:EXACTED=2",
  ]);
});

test("nested key order only: still all EXACTED", () => {
  assert.deepEqual(
    diff({ user: { name: "kim", age: 30 } }, { user: { age: 30, name: "kim" } }),
    ["user.age:EXACTED=30", "user.name:EXACTED=\"kim\""],
  );
});

// --- type changes ----------------------------------------------------------

test("number 1 vs string \"1\" is DELETED + CREATED, not equal", () => {
  assert.deepEqual(diff({ a: 1 }, { a: "1" }), [
    "a:DELETED=1",
    "a:CREATED=\"1\"",
  ]);
});

test("boolean true vs number 1 is DELETED + CREATED", () => {
  assert.deepEqual(diff({ a: true }, { a: 1 }), [
    "a:DELETED=true",
    "a:CREATED=1",
  ]);
});

test("object vs scalar: whole object DELETED, scalar CREATED", () => {
  assert.deepEqual(diff({ a: { x: 1 } }, { a: 5 }), [
    "a.x:DELETED=1",
    "a:CREATED=5",
  ]);
});

test("scalar vs object: scalar DELETED, whole object CREATED", () => {
  assert.deepEqual(diff({ a: 5 }, { a: { x: 1 } }), [
    "a:DELETED=5",
    "a.x:CREATED=1",
  ]);
});

test("null vs missing key: DELETED with NULL type", () => {
  const [record] = comparator.compare({ a: null }, {}).value;
  assert.equal(record.diffType, DiffType.DELETED);
  assert.equal(record.valueType, ValueType.NULL);
  assert.equal(record.value, null);
});

test("missing key vs null: CREATED with NULL type", () => {
  const [record] = comparator.compare({}, { a: null }).value;
  assert.equal(record.diffType, DiffType.CREATED);
  assert.equal(record.valueType, ValueType.NULL);
});

test("null vs null is EXACTED and recorded as NULL", () => {
  const [record] = comparator.compare({ a: null }, { a: null }).value;
  assert.equal(record.diffType, DiffType.EXACTED);
  assert.equal(record.valueType, ValueType.NULL);
});

test("null vs 0 and null vs false are changes", () => {
  assert.deepEqual(diff({ a: null }, { a: 0 }), ["a:DELETED=null", "a:CREATED=0"]);
  assert.deepEqual(diff({ a: null }, { a: false }), ["a:DELETED=null", "a:CREATED=false"]);
});

// --- nesting ----------------------------------------------------------------

test("deeply nested change is reported at its full path only", () => {
  const asis = { a: { b: { c: { d: 1, keep: true } } } };
  const tobe = { a: { b: { c: { d: 2, keep: true } } } };
  assert.deepEqual(diff(asis, tobe), [
    "a.b.c.d:DELETED=1",
    "a.b.c.d:CREATED=2",
    "a.b.c.keep:EXACTED=true",
  ]);
});

test("deleted nested object marks every leaf DELETED", () => {
  assert.deepEqual(diff({ a: { x: { y: 1 }, z: 2 } }, {}), [
    "a.x.y:DELETED=1",
    "a.z:DELETED=2",
  ]);
});

test("created nested object marks every leaf CREATED", () => {
  assert.deepEqual(diff({}, { a: { x: 1 } }), ["a.x:CREATED=1"]);
});

test("empty object vs empty object: no records", () => {
  assert.deepEqual(comparator.compare({}, {}).value, []);
});

test("empty object vs non-empty: leaves CREATED", () => {
  assert.deepEqual(diff({ a: {} }, { a: { x: 1 } }), ["a.x:CREATED=1"]);
});

// --- arrays -----------------------------------------------------------------

test("array order matters: elements compare by index", () => {
  assert.deepEqual(diff({ a: [1, 2] }, { a: [2, 1] }), [
    "a:DELETED=1",
    "a:CREATED=2",
    "a:DELETED=2",
    "a:CREATED=1",
  ]);
});

test("array growth: extra element CREATED; shrink: DELETED", () => {
  assert.deepEqual(diff([1], [1, 2]), [":EXACTED=1", ":CREATED=2"]);
  assert.deepEqual(diff([1, 2], [1]), [":EXACTED=1", ":DELETED=2"]);
});

test("array of objects compares element-wise", () => {
  assert.deepEqual(diff([{ x: 1 }], [{ x: 2 }]), [
    "x:DELETED=1",
    "x:CREATED=2",
  ]);
});

test("empty array vs empty array inside object: no leaf records", () => {
  assert.deepEqual(diff({ a: [] }, { a: [] }), []);
});

// --- root shapes --------------------------------------------------------------

test("root scalar comparison throws (only object/array roots supported)", () => {
  assert.throws(() => comparator.compare(1, 2), /Unexpected comparison/);
});

test("root object vs root array throws", () => {
  assert.throws(() => comparator.compare({}, []), /Unexpected comparison/);
});

// --- created/deleted array values and object<->array type changes ------------
// Regression: #compareDepthArray used an undefined `key` variable, so these
// comparisons threw ReferenceError instead of producing a diff.

test("deleted array-valued key marks elements DELETED", () => {
  assert.deepEqual(diff({ a: [1, 2] }, {}), ["a:DELETED=1", "a:DELETED=2"]);
});

test("created array-valued key marks elements CREATED", () => {
  assert.deepEqual(diff({}, { a: [1, 2] }), ["a:CREATED=1", "a:CREATED=2"]);
});

test("object vs array type change diffs both sides", () => {
  assert.deepEqual(diff({ a: { x: 1 } }, { a: [1] }), [
    "a.x:DELETED=1",
    "a:CREATED=1",
  ]);
});

