import { describe, expect, it } from "@effect/vitest";
import { ListQuestionSchema, queryOf } from "@louver/contracts/list/question";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

describe(queryOf, () => {
  it("cuts a long text to one that the server takes", () => {
    const query = queryOf(` ${Str.repeat("a", 999)}😀`);

    expect(query).toHaveLength(999);

    expect(Schema.is(ListQuestionSchema.fields.query)(query)).toBe(true);
  });
});
