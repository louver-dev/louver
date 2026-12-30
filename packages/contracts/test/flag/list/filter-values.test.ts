import { describe, expect, it } from "@effect/vitest";
import {
  FilterValuesSchema,
  filterValuesOf,
} from "@louver/contracts/flag/list/filter-values";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

const accepts = Schema.is(FilterValuesSchema);

describe(filterValuesOf, () => {
  it("leaves out what the server does not take", () => {
    const long = Str.repeat("a", 256);
    const many = Arr.makeBy(101, (index) => `Tag ${index}`);

    expect([accepts([long]), accepts(many)]).toStrictEqual([false, false]);

    const values = filterValuesOf([long, "Tag 0", ...many]);

    expect(accepts(values)).toBe(true);

    expect(values).toStrictEqual(Arr.take(many, 100));
  });
});
