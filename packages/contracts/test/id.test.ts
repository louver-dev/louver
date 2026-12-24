import { assert, describe, it } from "@effect/vitest";
import { ProjectIdSchema } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

describe("id", () => {
  it("has one spelling, so that every database finds it", () => {
    const id = "019b4a5e-7c1d-7abc-8def-0123456789ab";

    assert.deepStrictEqual(
      Arr.map(
        [id, Str.toUpperCase(id), "not an id"],
        Schema.is(ProjectIdSchema)
      ),
      [true, false, false]
    );
  });
});
