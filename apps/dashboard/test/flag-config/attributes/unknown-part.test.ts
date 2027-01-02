import { assert, describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { unknownPart } from "#dashboard/flag-config/attributes/unknown-part.ts";
import { aboutUser, known } from "#test/flag-config/attributes/described.ts";

const unknownIn = (
  written: Parameters<typeof aboutUser>[0],
  typing?: Parameters<typeof unknownPart>[2]
) => Option.getOrUndefined(unknownPart(known, aboutUser(written), typing));

describe(unknownPart, () => {
  it.each([
    { attribute: "plan", text: "pro, free" },
    { attribute: ' "plan" ', text: "pro" },
    { attribute: "seats", text: "5" },
    { attribute: "size", text: "5, large" },
    { attribute: "trial", text: "true, false" },
    { attribute: "country", text: "XX" },
    { attribute: "key", text: "ann" },
    { attribute: "  ", text: "pro" },
    { attribute: "plan", operator: "startsWith", text: "x" } as const,
    { attribute: "seats", operator: "lessThan", text: "5" } as const,
    { attribute: "trial", operator: "exists", text: "" } as const,
  ])("finds nothing in $attribute with $text", (written) => {
    expect(unknownIn(written)).toBeUndefined();
  });

  it("finds an attribute that only another kind has", () => {
    expect([
      unknownIn({ attribute: "plna" }),
      unknownIn({ attribute: "plan", kind: "team" }),
      unknownIn({ attribute: "key", kind: "team" }),
    ]).toStrictEqual([
      { name: "plna", type: "attribute" },
      { name: "team.plan", type: "attribute" },
      undefined,
    ]);
  });

  it("finds the values that do not fit", () => {
    expect([
      unknownIn({ attribute: "plan", text: "pro, pr0, 7" }),
      unknownIn({ attribute: "seats", text: "5, many" }),
      unknownIn({ attribute: "trial", text: "yes" }),
    ]).toStrictEqual([
      { name: "plan", type: "values", values: ["pr0", 7] },
      { name: "seats", type: "values", values: ["many"] },
      { name: "trial", type: "values", values: ["yes"] },
    ]);
  });

  it("asks for quotes if the values fit as texts", () => {
    expect([
      unknownIn({ attribute: "level", text: '1, "2"' }),
      unknownIn({ attribute: "country", text: "true" }),
    ]).toStrictEqual([
      { name: "level", type: "quotes", values: [1] },
      { name: "country", type: "quotes", values: [true] },
    ]);
  });

  it("finds a comparison that never fits", () => {
    expect([
      unknownIn({ operator: "lessThan", text: "5" }),
      unknownIn({ attribute: "seats", operator: "contains", text: "5" }),
    ]).toStrictEqual([
      { name: "plan", type: "operator" },
      { name: "seats", type: "operator" },
    ]);
  });

  it("finds nothing if no app describes anything", () => {
    const nothing = unknownPart([], aboutUser({ attribute: "plna" }));

    assert.isTrue(Option.isNone(nothing));
  });
});

const aboutPlan = {
  attribute: "plan",
  kind: "user",
  types: [],
  values: ["free"],
};

const typeWithKind = (kind: string, typing?: "attribute" | "kind") =>
  unknownIn({ attribute: "seats", kind }, typing)?.type;

describe("what a person is still typing", () => {
  it.each([
    { attribute: "pla" },
    { attribute: "team.se" },
    { attribute: "se", kind: "team" },
  ])("is no mistake in the attribute $attribute", (written) => {
    expect([
      unknownIn(written, "attribute")?.type,
      unknownIn(written, "value")?.type,
      unknownIn(written)?.type,
    ]).toStrictEqual([undefined, "attribute", "attribute"]);
  });

  it.each([
    { attribute: "lan" },
    { attribute: "plans" },
    { attribute: "plan", kind: "team" },
    { attribute: "team.seats" },
  ])("is a mistake if nothing can follow $attribute", (written) => {
    expect(unknownIn(written, "attribute")?.type).toBe("attribute");
  });

  it.each([{ operator: "lessThan", text: "5" } as const, { text: "5" }])(
    "is not compared with $text before the name is finished",
    (written) => {
      const longer = { ...aboutPlan, attribute: "plannedSeats" };
      const team = { ...aboutPlan, kind: "userTeam" };

      const isQuiet = (
        other: typeof aboutPlan,
        typing: Parameters<typeof unknownIn>[1]
      ) =>
        Option.isNone(
          unknownPart([...known, other], aboutUser(written), typing)
        );

      expect([
        isQuiet(longer, "attribute"),
        isQuiet(longer, "kind"),
        isQuiet(team, "kind"),
        isQuiet(team, "attribute"),
      ]).toStrictEqual([true, false, true, false]);
    }
  );

  it("is no mistake in the kind, if a known kind can follow", () => {
    expect([
      typeWithKind("te", "kind"),
      typeWithKind("te", "attribute"),
      typeWithKind("te"),
      typeWithKind("teams", "kind"),
    ]).toStrictEqual([undefined, "attribute", "attribute", "attribute"]);
  });

  it.each([
    { attribute: "plan", text: "pro, fr" },
    { attribute: "level", text: '"2", "1' },
    { attribute: "trial", text: "tr" },
    { attribute: "seats", text: "5, -" },
    { attribute: "seats", text: "1.0" },
  ])("is no mistake at the end of $text", (written) => {
    expect([
      unknownIn(written, "value")?.type,
      unknownIn(written, "attribute")?.type,
    ]).toStrictEqual([undefined, "values"]);
  });

  it("does not hide the other values", () => {
    expect([
      unknownIn({ text: "pr0, fr" }, "value"),
      unknownIn({ text: "fr, " }, "value"),
      unknownIn({ text: "fr, pro" }, "value"),
      unknownIn({ attribute: "level", text: "1" }, "value"),
    ]).toStrictEqual([
      { name: "plan", type: "values", values: ["pr0"] },
      { name: "plan", type: "values", values: ["fr"] },
      { name: "plan", type: "values", values: ["fr"] },
      { name: "level", type: "quotes", values: [1] },
    ]);
  });

  it("waits until a value in quotes is closed", () => {
    const office = {
      attribute: "office",
      kind: "user",
      types: [],
      values: [
        "New York, NY",
        'Hall "9", left',
        String.raw`say "\x"`,
        "North  Wing",
      ],
    };

    const valuesIn = (text: string) =>
      unknownPart([office], aboutUser({ attribute: "office", text }), "value");

    expect(
      Arr.map(
        [
          '"New York,',
          '"New York, N',
          '"New York, NY"',
          String.raw`"Hall \"9\",`,
          String.raw`"say \"\\x`,
          String.raw`"North \u0020Win`,
          '"New York, X',
        ],
        (text) => Option.isSome(valuesIn(text))
      )
    ).toStrictEqual([false, false, false, false, false, false, true]);
  });
});
