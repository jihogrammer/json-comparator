// Tests for identifier-based array item matching in js/utils/compare.js
// Run: node --test
//
// Arrays of objects carrying a unique identifier field (id, _id, key,
// name — tried in that order) are matched by that field instead of by
// index, so reordering and mid-array insertion/deletion stop producing
// masses of fake DELETED + CREATED records.

import { test } from "node:test";
import assert from "node:assert/strict";
import { comparator, DiffType } from "../js/utils/compare.js";

// All leaf records in the tree, in output order.
const leaves = (record) => {
  if (Array.isArray(record.value)) {
    return record.value.flatMap(leaves);
  }
  return [record];
};
const countBy = (record, diffType) =>
  leaves(record).filter((leaf) => leaf.diffType === diffType).length;
// Item records of a root array / of the array under `key`.
const items = (report, key) =>
  (key ? report.value.find((r) => r.key === key) : report).value;
const movedItems = (report, key) =>
  items(report, key).filter((r) => r.movedFrom !== null);

// --- matching and moves ------------------------------------------------------

test("rotation of 20 items: no fake changes, exactly one moved item", () => {
  const asis = Array.from({ length: 20 }, (_, i) => ({ id: i, v: `item-${i}` }));
  const tobe = [...asis.slice(1), asis[0]];
  const report = comparator.compare(asis, tobe);
  assert.equal(report.matchedBy, "id");
  assert.equal(countBy(report, DiffType.DELETED), 0);
  assert.equal(countBy(report, DiffType.CREATED), 0);
  assert.equal(countBy(report, DiffType.EXACTED), 40);
  const moved = movedItems(report);
  assert.equal(moved.length, 1);
  assert.equal(moved[0].movedFrom, 0);
  assert.equal(moved[0].movedTo, 19);
});

test("adjacent swap: one item marked moved, contents exact", () => {
  const report = comparator.compare(
    [{ id: 1 }, { id: 2 }, { id: 3 }],
    [{ id: 2 }, { id: 1 }, { id: 3 }],
  );
  assert.equal(countBy(report, DiffType.DELETED), 0);
  assert.equal(countBy(report, DiffType.CREATED), 0);
  assert.equal(movedItems(report).length, 1);
});

test("same order: matched, nothing moved", () => {
  const report = comparator.compare(
    [{ id: 1, v: "a" }, { id: 2, v: "b" }],
    [{ id: 1, v: "a" }, { id: 2, v: "b" }],
  );
  assert.equal(report.matchedBy, "id");
  assert.equal(movedItems(report).length, 0);
});

test("mid-array insertion: only the new item is CREATED, shifted items not moved", () => {
  const report = comparator.compare(
    [{ id: 1 }, { id: 2 }, { id: 3 }],
    [{ id: 1 }, { id: 9 }, { id: 2 }, { id: 3 }],
  );
  assert.equal(countBy(report, DiffType.CREATED), 1); // id: 9 leaf
  assert.equal(countBy(report, DiffType.DELETED), 0);
  assert.equal(movedItems(report).length, 0);
  // Created item stays at its to-be position.
  assert.deepEqual(
    items(report).map((r) => r.diffType),
    [DiffType.EXACTED, DiffType.CREATED, DiffType.EXACTED, DiffType.EXACTED],
  );
});

test("mid-array deletion: only the removed item is DELETED, near its old position", () => {
  const report = comparator.compare(
    [{ id: 1 }, { id: 2 }, { id: 3 }],
    [{ id: 1 }, { id: 3 }],
  );
  assert.equal(countBy(report, DiffType.DELETED), 1); // id: 2 leaf
  assert.equal(countBy(report, DiffType.CREATED), 0);
  assert.equal(movedItems(report).length, 0);
  assert.deepEqual(
    items(report).map((r) => r.diffType),
    [DiffType.EXACTED, DiffType.DELETED, DiffType.EXACTED],
  );
});

test("deletion of the last item is emitted at the end", () => {
  const report = comparator.compare(
    [{ id: 1 }, { id: 2 }],
    [{ id: 1 }],
  );
  assert.deepEqual(
    items(report).map((r) => r.diffType),
    [DiffType.EXACTED, DiffType.DELETED],
  );
});

test("move plus content change: inner diff shown and item marked moved", () => {
  const report = comparator.compare(
    [{ id: 1, price: 100 }, { id: 2, price: 200 }, { id: 3, price: 300 }],
    [{ id: 2, price: 200 }, { id: 3, price: 300 }, { id: 1, price: 150 }],
  );
  assert.equal(countBy(report, DiffType.DELETED), 1); // price 100
  assert.equal(countBy(report, DiffType.CREATED), 1); // price 150
  const moved = movedItems(report);
  assert.equal(moved.length, 1);
  assert.equal(moved[0].movedFrom, 0);
  assert.equal(moved[0].movedTo, 2);
  // The moved item is the one carrying the price change.
  const priceLeaf = moved[0].value.find((r) => r.key === "price");
  assert.equal(priceLeaf.diffType, DiffType.DELETED);
});

test("content change without move: inner diff only", () => {
  const report = comparator.compare(
    [{ id: 1, price: 100 }, { id: 2, price: 200 }],
    [{ id: 1, price: 100 }, { id: 2, price: 250 }],
  );
  assert.equal(movedItems(report).length, 0);
  assert.equal(countBy(report, DiffType.DELETED), 1);
  assert.equal(countBy(report, DiffType.CREATED), 1);
});

test("field added/removed inside a matched item still diffs", () => {
  const report = comparator.compare(
    [{ id: 1, a: 1 }, { id: 2 }],
    [{ id: 2 }, { id: 1, b: 2 }],
  );
  assert.equal(countBy(report, DiffType.DELETED), 1); // a
  assert.equal(countBy(report, DiffType.CREATED), 1); // b
});

// --- candidate selection -----------------------------------------------------

test("candidate order: id wins over name, _id/key/name used when id absent", () => {
  const both = comparator.compare(
    [{ id: 1, name: "a" }, { id: 2, name: "b" }],
    [{ id: 2, name: "b" }, { id: 1, name: "a" }],
  );
  assert.equal(both.matchedBy, "id");

  for (const field of ["_id", "key", "name"]) {
    const report = comparator.compare(
      [{ [field]: "x", v: 1 }, { [field]: "y", v: 2 }],
      [{ [field]: "y", v: 2 }, { [field]: "x", v: 1 }],
    );
    assert.equal(report.matchedBy, field);
    assert.equal(countBy(report, DiffType.DELETED), 0);
    assert.equal(countBy(report, DiffType.CREATED), 0);
  }
});

test("string ids match; numeric ids match", () => {
  const report = comparator.compare(
    [{ id: "a-1" }, { id: "a-2" }],
    [{ id: "a-2" }, { id: "a-1" }],
  );
  assert.equal(report.matchedBy, "id");
  assert.equal(movedItems(report).length, 1);
});

test("duplicate id falls through to the next candidate", () => {
  const report = comparator.compare(
    [{ id: 1, name: "a" }, { id: 1, name: "b" }],
    [{ id: 1, name: "b" }, { id: 1, name: "a" }],
  );
  assert.equal(report.matchedBy, "name");
  assert.equal(countBy(report, DiffType.DELETED), 0);
  assert.equal(countBy(report, DiffType.CREATED), 0);
});

// --- fallback to index comparison ---------------------------------------------

test("duplicate ids with no other candidate: index comparison", () => {
  const report = comparator.compare(
    [{ id: 1, v: "a" }, { id: 1, v: "b" }],
    [{ id: 1, v: "b" }, { id: 1, v: "a" }],
  );
  assert.equal(report.matchedBy, null);
  assert.equal(movedItems(report).length, 0);
  // Index comparison sees both v values change.
  assert.equal(countBy(report, DiffType.DELETED), 2);
  assert.equal(countBy(report, DiffType.CREATED), 2);
});

test("objects without any identifier field: index comparison", () => {
  const report = comparator.compare(
    [{ x: 1 }, { x: 2 }],
    [{ x: 2 }, { x: 1 }],
  );
  assert.equal(report.matchedBy, null);
  assert.equal(countBy(report, DiffType.DELETED), 2);
  assert.equal(countBy(report, DiffType.CREATED), 2);
});

test("identifier missing on some items: index comparison", () => {
  const report = comparator.compare(
    [{ id: 1 }, { v: 2 }],
    [{ v: 2 }, { id: 1 }],
  );
  assert.equal(report.matchedBy, null);
});

test("identifier type mismatch across sides: index comparison", () => {
  const report = comparator.compare(
    [{ id: 1 }, { id: 2 }],
    [{ id: "2" }, { id: "1" }],
  );
  assert.equal(report.matchedBy, null);
});

test("non-scalar identifier values do not qualify", () => {
  const report = comparator.compare(
    [{ id: { nested: 1 } }, { id: { nested: 2 } }],
    [{ id: { nested: 2 } }, { id: { nested: 1 } }],
  );
  assert.equal(report.matchedBy, null);
});

test("no overlapping identifier values: index comparison", () => {
  const report = comparator.compare(
    [{ id: 1, v: "a" }],
    [{ id: 2, v: "a" }],
  );
  assert.equal(report.matchedBy, null);
});

test("scalar arrays keep index comparison", () => {
  const report = comparator.compare({ a: [1, 2] }, { a: [2, 1] });
  const arrayRecord = report.value.find((r) => r.key === "a");
  assert.equal(arrayRecord.matchedBy, null);
  assert.equal(countBy(report, DiffType.DELETED), 2);
  assert.equal(countBy(report, DiffType.CREATED), 2);
});

test("mixed object/scalar arrays keep index comparison", () => {
  const report = comparator.compare(
    [{ id: 1 }, 2],
    [2, { id: 1 }],
  );
  assert.equal(report.matchedBy, null);
});

test("empty side: everything created/deleted, no matching", () => {
  const created = comparator.compare([], [{ id: 1 }]);
  assert.equal(created.matchedBy, null);
  assert.equal(countBy(created, DiffType.CREATED), 1);
  const deleted = comparator.compare([{ id: 1 }], []);
  assert.equal(deleted.matchedBy, null);
  assert.equal(countBy(deleted, DiffType.DELETED), 1);
});

// --- nesting -------------------------------------------------------------------

test("array nested under a key reports matchedBy on that array record", () => {
  const report = comparator.compare(
    { items: [{ id: 1 }, { id: 2 }], total: 2 },
    { items: [{ id: 2 }, { id: 1 }], total: 2 },
  );
  const arrayRecord = report.value.find((r) => r.key === "items");
  assert.equal(arrayRecord.matchedBy, "id");
  assert.equal(movedItems(report, "items").length, 1);
  assert.equal(countBy(report, DiffType.DELETED), 0);
  assert.equal(countBy(report, DiffType.CREATED), 0);
});

test("arrays nested inside matched items match independently", () => {
  const report = comparator.compare(
    [{ id: 1, tags: [{ name: "a" }, { name: "b" }] }, { id: 2, tags: [] }],
    [{ id: 2, tags: [] }, { id: 1, tags: [{ name: "b" }, { name: "a" }] }],
  );
  assert.equal(report.matchedBy, "id");
  assert.equal(countBy(report, DiffType.DELETED), 0);
  assert.equal(countBy(report, DiffType.CREATED), 0);
  const item1 = items(report).find(
    (r) => r.value.find((f) => f.key === "id")?.value === 1,
  );
  const tags = item1.value.find((r) => r.key === "tags");
  assert.equal(tags.matchedBy, "name");
  assert.equal(tags.value.filter((r) => r.movedFrom !== null).length, 1);
});

test("large reorder stays linear-ish and exact (1000 items reversed)", () => {
  const asis = Array.from({ length: 1000 }, (_, i) => ({ id: i }));
  const tobe = [...asis].reverse();
  const report = comparator.compare(asis, tobe);
  assert.equal(countBy(report, DiffType.DELETED), 0);
  assert.equal(countBy(report, DiffType.CREATED), 0);
  // Reversal: only one item can stay in relative order.
  assert.equal(movedItems(report).length, 999);
});
