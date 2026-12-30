import { describe, expect, it } from "@effect/vitest";
import { nobody } from "@louver/contracts/flag/maintainer";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import { FlagForm } from "#dashboard/flags/flag-form.ts";
import type {
  FlagFormField,
  FlagFormState,
} from "#dashboard/flags/flag-form.ts";

const { Edit } = FlagForm;

const type = (flag: FlagFormState, field: FlagFormField, text: string) =>
  FlagForm.edit(Edit.Typed({ field, text }))(flag);

const keyFor = (name: string) =>
  type(FlagForm.empty(), "name", name).fields.values.key;

const edit = (flag: FlagFormState, ...edits: readonly (typeof Edit.Type)[]) =>
  Arr.reduce(edits, flag, (current, next) => FlagForm.edit(next)(current));

const typed = (row: number, name: string, value: string) => [
  Edit.TypedVariant({ row, part: "name", text: name }),
  Edit.TypedVariant({ row, part: "value", text: value }),
];

const colors = edit(
  FlagForm.empty(),
  Edit.Typed({ field: "name", text: "Color" }),
  Edit.PickedKind({ kind: "own" }),
  ...typed(0, "blue", '"#0044cc"'),
  ...typed(1, "red", '{"hex": "#cc2200"}')
);

const details = (flag: FlagFormState) =>
  Option.getOrThrow(FlagForm.details(flag));

describe("what a new flag serves", () => {
  it("is true and false at first", () => {
    const flag = type(FlagForm.empty(), "name", "Checkout");

    expect(details(flag)).toMatchObject({
      clientSide: false,
      defaultVariants: { off: "off", on: "on" },
      variants: [
        { id: "on", value: true },
        { id: "off", value: false },
      ],
    });
  });

  it("is the JSON of the own variants, the first one when it is on", () => {
    expect(details(colors)).toMatchObject({
      defaultVariants: { off: "red", on: "blue" },
      variants: [
        { id: "blue", value: "#0044cc" },
        { id: "red", value: { hex: "#cc2200" } },
      ],
    });
  });

  it("moves to another variant when a served one goes away", () => {
    const flag = edit(
      colors,
      Edit.AddedVariant(),
      ...typed(2, "green", "3"),
      Edit.PickedServed({ row: 2, state: "on" }),
      Edit.RemovedVariant({ row: 2 })
    );

    expect(details(flag).defaultVariants).toStrictEqual({
      off: "red",
      on: "blue",
    });
  });

  it.each(["", "dark blue", "blue"])(
    "is not known with a second variant called %j",
    (name) => {
      const flag = edit(
        colors,
        Edit.TypedVariant({ part: "name", row: 1, text: name })
      );

      expect(FlagForm.details(flag)).toStrictEqual(Option.none());
    }
  );
});

describe("the name of a flag", () => {
  it("has no spaces around it", () => {
    expect(
      details(type(FlagForm.empty(), "name", "  New checkout ")).name
    ).toBe("New checkout");
  });
});

describe("a text that is too long", () => {
  it.each([
    { field: "name", max: 100, problem: "nameTooLong" },
    { field: "description", max: 2000, problem: "descriptionTooLong" },
  ] as const)("is a problem of the $field", ({ field, max, problem }) => {
    const named = type(FlagForm.empty(), "name", "Checkout");
    const longest = type(named, field, Str.repeat("a", max));
    const tooLong = type(named, field, Str.repeat("a", max + 1));

    expect(FlagForm.problem(FlagForm.submit(longest), field)).toStrictEqual(
      Option.none()
    );

    expect(FlagForm.problem(FlagForm.submit(tooLong), field)).toStrictEqual(
      Option.some(problem)
    );

    expect(FlagForm.details(tooLong)).toStrictEqual(Option.none());
  });
});

describe("the key of a new flag", () => {
  it.each([
    ["Neue Kassenübersicht", "neue-kassenuebersicht"],
    ["  Grüße, 2. Straße! ", "gruesse-2-strasse"],
    ["Café à la carte", "cafe-a-la-carte"],
    ["購物車", ""],
  ])("reads like the name %s", (name, key) => {
    expect(keyFor(name)).toBe(key);
  });

  it("stops following the name after the person changes it", () => {
    const flag = Fn.pipe(
      FlagForm.empty(),
      (empty) => type(empty, "name", "Checkout"),
      (named) => type(named, "key", "checkout-2027"),
      (keyed) => type(keyed, "name", "New checkout")
    );

    expect(flag.fields.values.key).toBe("checkout-2027");
  });
});

describe("the details of a flag that is there", () => {
  it.each([
    flagOf(1),
    flagOf(1, {
      clientSide: true,
      defaultVariants: { off: "small", on: "large" },
      maintainerId: nobody,
      tags: ["shop", "price, net"],
      variants: [
        { id: "small", value: { size: 3 } },
        { id: "large", value: "XL" },
      ],
    }),
  ])("stay as they are without an edit", (flag) => {
    expect(details(FlagForm.open(flag))).toStrictEqual(
      Struct.pick(flag, [
        "clientSide",
        "defaultVariants",
        "description",
        "key",
        "maintainerId",
        "name",
        "tags",
        "variants",
      ])
    );
  });
});
