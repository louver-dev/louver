import { apply } from "@louver/core/change/apply";
import {
  deleteUser,
  lookalikes,
  readDeletedUser,
} from "@louver/core/change/delete-user";
import { changeSegment } from "@louver/core/change/segment-steps";
import type {
  AttributeCondition,
  AttributeTest,
} from "@louver/core/ruleset/condition";
import { nothingSaved } from "@louver/core/saved";
import { describe, expect, it } from "vite-plus/test";

import { at, changeCheckout, editor, savedAfter } from "#test/setup/changes.ts";

const ada = { attributes: [], key: "4711", kind: "user" };

const about = (
  attribute: string,
  test: AttributeTest,
  part: Partial<AttributeCondition> = {}
) =>
  ({
    attribute,
    kind: "user",
    negate: false,
    test,
    type: "attribute",
    ...part,
  }) satisfies AttributeCondition;

const not = { negate: true };

const isOneOf = (...values: readonly (number | string)[]) =>
  ({ operator: "in", values }) satisfies AttributeTest;

const rule = (id: string, ...conditions: readonly AttributeCondition[]) =>
  ({ conditions, id, serve: { type: "variant", variant: "off" } }) as const;

const target = (kind: string, ...keys: readonly string[]) => ({
  keys,
  kind,
  variant: "off",
});

const refused: readonly {
  readonly call: Parameters<typeof readDeletedUser>;
  readonly problem: string;
}[] = [
  { call: [""], problem: "key has to be a text that is not empty" },
  // @ts-expect-error A number never equals a key in the flags.
  { call: [4711], problem: "key has to be a text that is not empty" },
  // @ts-expect-error The app did not find the user.
  { call: [], problem: "key has to be a text that is not empty" },
  {
    // @ts-expect-error This is the kind and not an object with it.
    call: ["4711", "device"],
    problem:
      "options is not a plain object. Use an object with kind or attributes",
  },
  {
    // @ts-expect-error This is the list and not an object with it.
    call: ["4711", ["userId"]],
    problem:
      "options is not a plain object. Use an object with kind or attributes",
  },
  {
    // @ts-expect-error This is nothing, for example because a setting is missing.
    call: ["4711", null],
    problem:
      "options is not a plain object. Use an object with kind or attributes",
  },
  {
    call: ["4711", Object.defineProperty({}, "kind", { value: "device" })],
    problem:
      "options is not a plain object. Use an object with kind or attributes",
  },
  {
    // @ts-expect-error The name of the option is wrong.
    call: ["4711", { kinds: "device" }],
    problem: 'options has "kinds". Use kind or attributes',
  },
  {
    call: ["4711", { kind: "" }],
    problem: "kind has to be a text that is not empty",
  },
  {
    // @ts-expect-error This is a number and not a text.
    call: ["4711", { kind: 3 }],
    problem: "kind has to be a text that is not empty",
  },
  {
    // @ts-expect-error This is nothing and not a text.
    call: ["4711", { kind: null }],
    problem: "kind has to be a text that is not empty",
  },
  {
    // @ts-expect-error This is a text and not a list.
    call: ["4711", { attributes: "userId" }],
    problem: "attributes has to be a list of texts that are not empty",
  },
  {
    // @ts-expect-error This is nothing and not a list.
    call: ["4711", { attributes: null }],
    problem: "attributes has to be a list of texts that are not empty",
  },
  {
    call: ["4711", { attributes: ["userId", ""] }],
    problem: "attributes has to be a list of texts that are not empty",
  },
  {
    call: ["4711", { attributes: Object.assign([], { length: 1 }) }],
    problem: "attributes has to be a list of texts that are not empty",
  },
];

describe(readDeletedUser, () => {
  it("takes the usual kind and no attributes, unless the app names others", () => {
    expect(readDeletedUser("4711")).toStrictEqual(ada);

    expect(
      readDeletedUser("4711", { attributes: ["owner"], kind: "device" })
    ).toStrictEqual({ attributes: ["owner"], key: "4711", kind: "device" });
  });

  it("reads the options once, and keeps them if the app changes its own", () => {
    const reads: string[] = [];
    const attributes = ["owner"];

    const user = readDeletedUser("4711", {
      attributes,
      get kind() {
        reads.push("kind");

        return `device${reads.length}`;
      },
    });

    attributes.push("managerId");

    expect(user).toStrictEqual({
      attributes: ["owner"],
      key: "4711",
      kind: "device1",
    });
  });

  it("refuses a kind that only comes from defaults of the app", () => {
    const defaults = { kind: "device" };
    const options = {};

    Object.setPrototypeOf(defaults, null);

    Object.setPrototypeOf(options, defaults);

    expect(() => readDeletedUser("4711", options)).toThrow(
      "options is not a plain object"
    );
  });

  it.each(refused)("refuses $call, because $problem", ({ call, problem }) => {
    expect(() => readDeletedUser(...call)).toThrow(problem);
  });
});

describe(deleteUser, () => {
  it("takes the user out of the exceptions, the segments and the rules", () => {
    const saved = savedAfter(
      changeCheckout({
        rules: [
          rule("both", about("key", isOneOf("4711", "4712"))),
          rule("notBoth", about("key", isOneOf("4711", "4712"), not)),
          rule("only", about("key", isOneOf("4711"))),
          rule("not", about("key", isOneOf("4711"), not)),
          rule(
            "andPro",
            about("key", isOneOf("4711")),
            about("plan", isOneOf("pro"))
          ),
          rule("everyone"),
        ],
        targets: [target("user", "4711", "4712"), target("team", "4711")],
      }),
      changeSegment("testers", (segment) => ({
        ...segment,
        excluded: [{ keys: ["4712", "4711"], kind: "user" }],
        included: [{ keys: ["4711"], kind: "user" }],
        rules: [{ conditions: [about("key", isOneOf("4711"))] }],
      })),
      deleteUser(ada)
    );

    expect(saved.flags["checkout"]).toMatchObject({
      rules: [
        rule("both", about("key", isOneOf("4712"))),
        rule("notBoth", about("key", isOneOf("4712"), not)),
        rule("not", about("key", { operator: "exists" })),
        rule("everyone"),
      ],
      targets: [target("user", "4712"), target("team", "4711")],
    });

    expect(saved.segments["testers"]).toMatchObject({
      excluded: [{ keys: ["4712"], kind: "user" }],
      included: [],
      rules: [],
    });
  });

  it("takes the user out of the attributes that hold keys of users, as a text or a number", () => {
    const saved = savedAfter(
      changeCheckout({
        rules: [
          rule("user", about("userId", isOneOf("4711", 4711, 4712))),
          rule("team", about("userId", isOneOf("4711"), { kind: "team" })),
          rule("level", about("level", isOneOf("4711"))),
        ],
      }),
      deleteUser({ ...ada, attributes: ["userId"] })
    );

    expect(saved.flags["checkout"]?.rules).toStrictEqual([
      rule("user", about("userId", isOneOf(4712))),
      rule("team", about("userId", isOneOf("4711"), { kind: "team" })),
      rule("level", about("level", isOneOf("4711"))),
    ]);
  });

  it("leaves nobody who looks after the flags of the user", () => {
    const kept = savedAfter(
      changeCheckout({ maintainer: "4711" }),
      deleteUser({ ...ada, kind: "team" })
    );

    const cleaned = savedAfter(
      changeCheckout({ maintainer: "4711" }),
      deleteUser(ada)
    );

    const other = savedAfter(
      changeCheckout({ maintainer: "4712" }),
      deleteUser(ada)
    );

    expect(kept.flags["checkout"]?.maintainer).toBe("4711");

    expect(cleaned.flags["checkout"]?.maintainer).toBe("");

    expect(other.flags["checkout"]?.maintainer).toBe("4712");
  });

  it("needs an admin", () => {
    expect(() =>
      apply(nothingSaved, deleteUser(ada), { at, person: editor })
    ).toThrow('This change needs the role "admin"');
  });
});

describe(lookalikes, () => {
  it("finds each attribute that may still mean the user", () => {
    const contains = { operator: "contains", values: ["4711"] } as const;

    const saved = savedAfter(
      changeCheckout({
        rules: [
          rule(
            "key",
            about("key", isOneOf("4711", "4712")),
            about("key", contains)
          ),
          rule("team", about("key", isOneOf("4711"), { kind: "team" })),
          rule("level", about("level", isOneOf(4711))),
          rule("again", about("level", isOneOf(4711))),
          rule("other", about("size", isOneOf("47110"))),
          rule("not", about("plan", isOneOf("4711"), not)),
          rule("owner", about("level", contains, { kind: "team" })),
        ],
      }),
      changeSegment("testers", (segment) => ({
        ...segment,
        rules: [
          {
            conditions: [about("owner", isOneOf("4711"), { kind: "device" })],
          },
        ],
      })),
      deleteUser(ada)
    );

    expect(lookalikes(saved, ada)).toStrictEqual([
      { attribute: "key", key: "checkout", kind: "user", what: "flag" },
      { attribute: "level", key: "checkout", kind: "user", what: "flag" },
      { attribute: "plan", key: "checkout", kind: "user", what: "flag" },
      { attribute: "level", key: "checkout", kind: "team", what: "flag" },
      { attribute: "owner", key: "testers", kind: "device", what: "segment" },
    ]);
  });
});
