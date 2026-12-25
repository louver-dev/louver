import { describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";

import { NewFlag } from "../../src/flags/new-flag.ts";
import type { NewFlagField, NewFlagState } from "../../src/flags/new-flag.ts";

const { Edit } = NewFlag;

const type = (flag: NewFlagState, field: NewFlagField, text: string) =>
  NewFlag.edit(flag, Edit.Typed({ field, text }));

const keyFor = (name: string) =>
  type(NewFlag.empty(), "name", name).fields.values.key;

const edit = (flag: NewFlagState, ...edits: readonly (typeof Edit.Type)[]) =>
  Arr.reduce(edits, flag, (current, next) => NewFlag.edit(current, next));

const typed = (row: number, name: string, value: string) => [
  Edit.TypedVariant({ row, part: "name", text: name }),
  Edit.TypedVariant({ row, part: "value", text: value }),
];

const colors = edit(
  NewFlag.empty(),
  Edit.Typed({ field: "name", text: "Color" }),
  Edit.PickedKind({ kind: "own" }),
  ...typed(0, "blue", '"#0044cc"'),
  ...typed(1, "red", '{"hex": "#cc2200"}')
);

const details = (flag: NewFlagState) =>
  Option.getOrThrow(NewFlag.details(flag));

describe("what a new flag serves", () => {
  it("is true and false at first", () => {
    const flag = type(NewFlag.empty(), "name", "Checkout");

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

      expect(NewFlag.details(flag)).toStrictEqual(Option.none());
    }
  );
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
      NewFlag.empty(),
      (empty) => type(empty, "name", "Checkout"),
      (named) => type(named, "key", "checkout-2027"),
      (keyed) => type(keyed, "name", "New checkout")
    );

    expect(flag.fields.values.key).toBe("checkout-2027");
  });
});
