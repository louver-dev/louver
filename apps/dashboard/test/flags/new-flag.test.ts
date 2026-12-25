import { describe, expect, it } from "@effect/vitest";
import * as Fn from "effect/Function";

import { NewFlag } from "../../src/flags/new-flag.ts";

const keyFor = (name: string) =>
  NewFlag.change(NewFlag.empty(), "name", name).fields.values.key;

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
      (empty) => NewFlag.change(empty, "name", "Checkout"),
      (named) => NewFlag.change(named, "key", "checkout-2027"),
      (keyed) => NewFlag.change(keyed, "name", "New checkout")
    );

    expect(flag.fields.values.key).toBe("checkout-2027");
  });
});
