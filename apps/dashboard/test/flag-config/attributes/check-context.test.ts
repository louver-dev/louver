import { describe, expect, it } from "@effect/vitest";

import {
  contextOf,
  kindsWithoutKey,
} from "#dashboard/flag-config/attributes/check-context.ts";

const typed = (kind: string, attribute: string, text: string) => ({
  attribute,
  kind,
  text,
});

describe("the context of a check", () => {
  it("has numbers, lists and texts, and leaves empty fields out", () => {
    expect(
      contextOf([
        typed("user", "key", " 42 "),
        typed("user", "age", "30"),
        typed("user", "roles", "admin, editor"),
        typed("user", "zip", '"01067"'),
        typed("user", "country", " "),
        typed("organization", "key", ""),
      ])
    ).toStrictEqual({
      user: { age: 30, key: "42", roles: ["admin", "editor"], zip: "01067" },
    });
  });

  it.each([
    ["nothing at all", [typed("user", "key", " ")], ["user"]],
    ["a person", [typed("user", "key", "ann")], []],
    [
      "another kind instead of a person",
      [typed("user", "key", ""), typed("device", "key", "till-1")],
      [],
    ],
    [
      "an attribute of nobody",
      [typed("user", "key", "ann"), typed("device", "model", "x")],
      ["device"],
    ],
  ])("with %s, says whose key is missing", (_name, fields, missing) => {
    expect(kindsWithoutKey(fields)).toStrictEqual(missing);
  });
});
