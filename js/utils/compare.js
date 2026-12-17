"use strict";

export const DiffType = Object.freeze({
  EXACTED: "EXACTED",
  DELETED: "DELETED",
  CREATED: "CREATED",
});

// Identifier fields tried, in order, to match array items across sides
// instead of comparing them by index. See #matchKeyOf in Comparator.
export const MatchKeyCandidates = Object.freeze(["id", "_id", "key", "name"]);

export const ValueType = Object.freeze({
  NULL: "NULL",
  SCALAR: "SCALAR",
  OBJECT: "OBJECT",
  ARRAY: "ARRAY",

  of: (instnace) => {
    if (instnace === null) return ValueType.NULL;

    const type = typeof(instnace);

    if (type === "number" || type === "string" || type === "boolean") {
      return ValueType.SCALAR;
    }
    if (type === "object") {
      return instnace.constructor === Array ? ValueType.ARRAY : ValueType.OBJECT;
    }

    throw new Error("Unexpected type: " + instnace);
  },
});

class DiffRecord {
  /**
   * @param {string} key
   * @param {string | number | boolean | DiffRecord[] | null} value
   * @param {ValueType} valueType
   * @param {DiffType} diffType
   */
  constructor(key, value, valueType, diffType) {
    this.key = key;
    this.value = value;
    this.valueType = valueType;
    this.diffType = diffType;
    // Array records matched by identifier: the field name used ("id", ...).
    // Null when the array was compared by index.
    this.matchedBy = null;
    // Item records whose relative order changed under identifier matching:
    // 0-based index on each side. Null when the item did not move.
    this.movedFrom = null;
    this.movedTo = null;
  }

  static compare = (a, b) => {
    if (a.key === b.key) {
      if (DiffType.CREATED === a.diffType) {
        return 1;
      } else if (DiffType.DELETED === a.diffType) {
        return -1;
      } else {
        0
      }
    }

    if (a.key > b.key) {
      return 1;
    }

    if (b.key > a.key) {
      return -1;
    }

    return 0;
  };
}

class Comparator {
  #compareDepth = (value, diffType) => {
    const valueType = ValueType.of(value);

    if (ValueType.OBJECT === valueType) {
      return this.#compareDepthObject(value, diffType);
    }
    if (ValueType.ARRAY === valueType) {
      return this.#compareDepthArray(value, diffType);
    }
    return value;
  };

  #compareDepthObject = (object, diffType) => {
    const result = [];

    for (const key in object) {
      const value = object[key];
      const valueType = ValueType.of(value);

      if (ValueType.OBJECT === valueType) {
        result.push(new DiffRecord(key, this.#compareDepthObject(value, diffType), ValueType.OBJECT, diffType));
      } else if (ValueType.ARRAY === valueType) {
        result.push(new DiffRecord(key, this.#compareDepthArray(value, diffType), ValueType.ARRAY, diffType));
      } else {
        result.push(new DiffRecord(key, value, valueType, diffType));
      }
    }

    result.sort(DiffRecord.compare);
    return result;
  };

  #compareDepthArray = (array, diffType) => {
    const result = [];

    for(let i = 0; i < array.length; i++) {
      const value = array[i];
      const valueType = ValueType.of(value);

      if (ValueType.OBJECT === valueType) {
        result.push(new DiffRecord(null, this.#compareDepthObject(value, diffType), ValueType.OBJECT, diffType));
      } else if (ValueType.ARRAY === valueType) {
        result.push(new DiffRecord(null, this.#compareDepthArray(value, diffType), ValueType.ARRAY, diffType));
      } else {
        result.push(new DiffRecord(null, value, valueType, diffType));
      }
    }

    return result;
  };

  #compareRoot = (result, asis, tobe, key) => {
    const asisType = ValueType.of(asis);
    const tobeType = ValueType.of(tobe);

    if (asisType === tobeType) {
      if (ValueType.OBJECT === asisType) {
        result.push(new DiffRecord(key, this.#compareObject(asis, tobe), ValueType.OBJECT, DiffType.EXACTED));
      } else if (ValueType.ARRAY === asisType) {
        const { records, matchedBy } = this.#compareArray(asis, tobe);
        const record = new DiffRecord(key, records, ValueType.ARRAY, DiffType.EXACTED);
        record.matchedBy = matchedBy;
        result.push(record);
      } else {
        if (asis === tobe) {
          result.push(new DiffRecord(key, asis, asisType, DiffType.EXACTED));
        } else {
          result.push(new DiffRecord(key, asis, asisType, DiffType.DELETED));
          result.push(new DiffRecord(key, tobe, tobeType, DiffType.CREATED));
        }
      }
    } else {
      result.push(new DiffRecord(key, this.#compareDepth(asis, DiffType.DELETED), asisType, DiffType.DELETED));
      result.push(new DiffRecord(key, this.#compareDepth(tobe, DiffType.CREATED), tobeType, DiffType.CREATED));
    }
  }

  // Pick an identifier field to match array items by, or null to compare
  // by index. A candidate qualifies only when every item on both sides is
  // an object carrying that field with a string/number value, the values
  // are unique within each side, all values share one type, and at least
  // one value appears on both sides. Anything else (missing field,
  // duplicates, mixed types, no overlap, scalar items) falls through to
  // the next candidate and finally to index comparison.
  #matchKeyOf = (asis, tobe) => {
    if (asis.length === 0 || tobe.length === 0) {
      return null;
    }
    const isObject = (item) => ValueType.OBJECT === ValueType.of(item);
    if (!asis.every(isObject) || !tobe.every(isObject)) {
      return null;
    }

    for (const candidate of MatchKeyCandidates) {
      const valuesOf = (items) => {
        const values = new Map();
        for (const item of items) {
          if (!Object.hasOwn(item, candidate)) {
            return null;
          }
          const value = item[candidate];
          if ("string" !== typeof(value) && "number" !== typeof(value)) {
            return null;
          }
          if (values.has(value)) {
            return null;
          }
          values.set(value, item);
        }
        return values;
      };

      const asisValues = valuesOf(asis);
      const tobeValues = valuesOf(tobe);
      if (!asisValues || !tobeValues) {
        continue;
      }
      const types = new Set([...asisValues.keys(), ...tobeValues.keys()].map((v) => typeof(v)));
      if (types.size !== 1) {
        continue;
      }
      if (![...asisValues.keys()].some((v) => tobeValues.has(v))) {
        continue;
      }
      return candidate;
    }

    return null;
  };

  // Indices (into `sequence`) of one longest increasing subsequence.
  // Matched items outside it are the ones whose relative order changed;
  // items merely shifted by an insertion/deletion stay in the subsequence
  // and are not reported as moved.
  #stableIndices = (sequence) => {
    const tails = []; // tails[k] = index of smallest tail of an inc. subseq. of length k+1
    const prev = new Array(sequence.length).fill(-1);
    for (let i = 0; i < sequence.length; i++) {
      let lo = 0;
      let hi = tails.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sequence[tails[mid]] < sequence[i]) {
          lo = mid + 1;
        } else {
          hi = mid;
        }
      }
      if (lo > 0) {
        prev[i] = tails[lo - 1];
      }
      tails[lo] = i;
    }
    const stable = new Set();
    for (let i = tails.length ? tails[tails.length - 1] : -1; i !== -1; i = prev[i]) {
      stable.add(i);
    }
    return stable;
  };

  #compareArrayByMatchKey = (asis, tobe, matchKey) => {
    const asisIndexByValue = new Map(asis.map((item, i) => [item[matchKey], i]));
    const tobeValues = new Set(tobe.map((item) => item[matchKey]));

    // Matched pairs in to-be order; which of them actually moved?
    const matched = [];
    tobe.forEach((item, tobeIndex) => {
      const asisIndex = asisIndexByValue.get(item[matchKey]);
      if (asisIndex !== undefined) {
        matched.push({ asisIndex, tobeIndex });
      }
    });
    const stable = this.#stableIndices(matched.map((pair) => pair.asisIndex));
    const movedTobeIndices = new Set(
      matched.filter((_, i) => !stable.has(i)).map((pair) => pair.tobeIndex),
    );

    const result = [];
    // Deleted items are emitted just before the first matched item that
    // used to follow them, so they stay near their original position.
    const deleted = asis
      .map((item, asisIndex) => ({ item, asisIndex }))
      .filter(({ item }) => !tobeValues.has(item[matchKey]));
    let deletedCursor = 0;
    const emitDeletedBefore = (asisIndexLimit) => {
      while (deletedCursor < deleted.length && deleted[deletedCursor].asisIndex < asisIndexLimit) {
        const { item } = deleted[deletedCursor++];
        result.push(new DiffRecord(null, this.#compareDepth(item, DiffType.DELETED), ValueType.OBJECT, DiffType.DELETED));
      }
    };

    tobe.forEach((item, tobeIndex) => {
      const asisIndex = asisIndexByValue.get(item[matchKey]);
      if (asisIndex === undefined) {
        result.push(new DiffRecord(null, this.#compareDepth(item, DiffType.CREATED), ValueType.OBJECT, DiffType.CREATED));
        return;
      }
      emitDeletedBefore(asisIndex);
      const before = result.length;
      this.#compareRoot(result, asis[asisIndex], item, null);
      if (movedTobeIndices.has(tobeIndex) && result.length > before) {
        result[before].movedFrom = asisIndex;
        result[before].movedTo = tobeIndex;
      }
    });
    emitDeletedBefore(Infinity);

    return result;
  };

  #compareArray = (asis, tobe) => {
    const matchedBy = this.#matchKeyOf(asis, tobe);
    if (matchedBy) {
      return { records: this.#compareArrayByMatchKey(asis, tobe, matchedBy), matchedBy };
    }

    const result = [];

    for (let i = 0; i < Math.max(asis.length, tobe.length); i++) {
      if (i < asis.length && i < tobe.length) {
        this.#compareRoot(result, asis[i], tobe[i], null);
      } else if (i < asis.length) {
        result.push(new DiffRecord(null, this.#compareDepth(asis[i], DiffType.DELETED), ValueType.of(asis[i]), DiffType.DELETED));
      } else {
        result.push(new DiffRecord(null, this.#compareDepth(tobe[i], DiffType.CREATED), ValueType.of(tobe[i]), DiffType.CREATED));
      }
    }

    return { records: result, matchedBy: null };
  }

  #compareObject = (asis, tobe) => {
    const result = [];

    for (const key in asis) {
      if (tobe.hasOwnProperty(key)) {
        this.#compareRoot(result, asis[key], tobe[key], key);
      } else {
        result.push(new DiffRecord(key, this.#compareDepth(asis[key], DiffType.DELETED), ValueType.of(asis[key]), DiffType.DELETED));
      }
    }

    for (const key in tobe) {
      if (asis.hasOwnProperty(key)) {
        // NO-OP
      } else {
        result.push(new DiffRecord(key, this.#compareDepth(tobe[key], DiffType.CREATED), ValueType.of(tobe[key]), DiffType.CREATED));
      }
    }

    result.sort(DiffRecord.compare);
    return result;
  }

  compare = (asis, tobe) => {
    const asisType = ValueType.of(asis);
    const tobeType = ValueType.of(tobe);

    if (ValueType.OBJECT === asisType && ValueType.OBJECT === tobeType) {
      return new DiffRecord(null, this.#compareObject(asis, tobe), ValueType.OBJECT, null);
    } else if (ValueType.ARRAY === asisType && ValueType.ARRAY === tobeType) {
      const { records, matchedBy } = this.#compareArray(asis, tobe);
      const record = new DiffRecord(null, records, ValueType.ARRAY, null);
      record.matchedBy = matchedBy;
      return record;
    } else {
      throw new Error(`Unexpected comparison: '${JSON.stringify(asis)}' and '${JSON.stringify(tobe)}'`);
    }
  };
}

export const comparator = new Comparator();
