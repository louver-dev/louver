import {
  changeFlag,
  deleteFlag,
  withValue,
} from "@louver/core/change/flag-steps";
import { changeSegment } from "@louver/core/change/segment-steps";
import { simpleFlags } from "@louver/core/definition";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  checkout,
  color,
  savedAfter,
  serveColor,
  servedTo,
  turnOn,
} from "#test/setup/changes.ts";

describe(changeFlag, () => {
  it("creates a flag that is off and has the name of its key", () => {
    const key = `a${"b".repeat(119)}`;

    const saved = savedAfter(
      changeFlag({ ...checkout, key }, (flag) => flag)("salt")
    );

    expect(saved.flags[key]).toMatchObject({
      clientSide: false,
      name: key.slice(0, 100),
      on: false,
      salt: "salt",
      variants: [{ id: "off", value: false }],
    });
  });

  it.each([true, false])(
    "gives everyone the default value %s until somebody turns a new flag off",
    (value) => {
      const beta = simpleFlags.boolean("beta", { default: value });
      const ada = { key: "ada" };

      const tagged = savedAfter(
        changeFlag(beta, (flag) => ({ ...flag, tags: ["shop"] }))("salt")
      );

      const off = savedAfter(
        changeFlag(beta, (flag) => ({ ...flag, on: false }))("salt")
      );

      expect(servedTo(tagged, beta, ada)).toBe(value);

      expect(servedTo(off, beta, ada)).toBe(false);
    }
  );

  it("refuses a value that JSON would change", () => {
    const step = changeFlag(checkout, (flag) => ({
      ...flag,
      variants: [...flag.variants, { id: "part", value: Number.NaN }],
    }))("salt");

    expect(() => savedAfter(step)).toThrow(
      "flags.checkout.variants[1].value has a part that JSON cannot hold"
    );
  });

  it("needs a default value that JSON can hold only to create the flag", () => {
    const limits = {
      default: "\uD800",
      key: "checkout",
      parse: () => null,
    };

    const change = changeFlag(limits, (flag) => ({ ...flag, tags: ["shop"] }))(
      "salt"
    );

    expect(() => savedAfter(change)).toThrow(
      "default has a NUL character or broken Unicode"
    );

    expect(savedAfter(turnOn(), change).flags["checkout"]?.tags).toStrictEqual([
      "shop",
    ]);
  });

  it("names a variant after its value, if the value can be an id", () => {
    const saved = savedAfter(
      serveColor("red"),
      serveColor("sky blue"),
      serveColor("value-2"),
      serveColor("#fff"),
      serveColor("red")
    );

    expect(saved.flags["color"]?.variants).toStrictEqual([
      { id: "grey", value: "grey" },
      { id: "red", value: "red" },
      { id: "value-1", value: "sky blue" },
      { id: "value-2", value: "value-2" },
      { id: "value-3", value: "#fff" },
    ]);
  });
});

describe("an `edit` that does not return everything", () => {
  it.each([
    // @ts-expect-error It returns nothing.
    changeFlag(checkout, vi.fn<() => void>())("salt"),
    // @ts-expect-error It returns a promise.
    changeFlag(checkout, async (flag) => await Promise.resolve(flag))("salt"),
    changeFlag(
      checkout,
      // @ts-expect-error It returns a promise.
      async () => await Promise.reject(new Error("broken"))
    )("salt"),
    // @ts-expect-error It returns nothing.
    changeSegment("testers", vi.fn<() => void>()),
  ])("is refused", (step) => {
    expect(() => savedAfter(step)).toThrow(
      "is not a plain object. `edit` has to return everything"
    );
  });
});

describe(withValue, () => {
  it("keeps the number 1 and the text 1 apart", () => {
    const saved = savedAfter(
      changeFlag(checkout, (flag) => {
        const { flag: withNumber } = withValue(flag, 1);

        return withValue(withNumber, "1").flag;
      })("salt")
    );

    expect(saved.flags["checkout"]?.variants).toStrictEqual([
      { id: "off", value: false },
      { id: "1", value: 1 },
      { id: "value-1", value: "1" },
    ]);
  });
});

describe(deleteFlag, () => {
  it("gives the app the default value again, and leaves the other flags", () => {
    const saved = savedAfter(turnOn(), serveColor("red"), deleteFlag(color));

    expect(servedTo(saved, color, { key: "ada" })).toBe("grey");

    expect(servedTo(saved, checkout, { key: "ada" })).toBe(true);
  });
});
