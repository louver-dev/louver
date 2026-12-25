import { assert, describe, it } from "@effect/vitest";
import { TagsSchema } from "@louver/contracts/flag/tags";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

describe("tags", () => {
  it("a flag has at most 20 short words, each of them once", () => {
    const isValid = Schema.is(TagsSchema);

    const refused = [
      [""],
      [" checkout"],
      ["a\0b"],
      [Str.repeat("a", 51)],
      ["checkout", "search", "checkout"],
      Arr.makeBy(21, String),
    ];

    assert.isTrue(isValid([]));

    assert.isTrue(isValid([...Arr.makeBy(19, String), Str.repeat("a", 50)]));

    assert.deepStrictEqual(
      Arr.filter(refused, (tags) => isValid(tags)),
      []
    );
  });
});
