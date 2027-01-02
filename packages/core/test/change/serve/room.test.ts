import { apply } from "@louver/core/change/apply";
import { changeFlag } from "@louver/core/change/flag-steps";
import { serve } from "@louver/core/change/serve";
import type { Step } from "@louver/core/change/step";
import type { SavedFlag, SavedFlags } from "@louver/core/saved";
import { describe, expect, it } from "vite-plus/test";

import {
  at,
  color,
  editor,
  savedAfter,
  serveColor,
  servedTo,
} from "#test/setup/changes.ts";

const most = 50;

const numbered = (count: number, name: string) =>
  Array.from({ length: count }, (_, index) => ({
    id: `${name}-${index}`,
    value: `${name}-${index}`,
  }));

const withVariants = (
  variants: SavedFlag["variants"],
  saved = savedAfter(serveColor("red"))
) => {
  const { color: flag } = saved.flags;

  return flag === undefined
    ? saved
    : {
        ...saved,
        flags: {
          color: { ...flag, variants: [...flag.variants, ...variants] },
        },
      };
};

const idsOf = ({ flags }: SavedFlags) =>
  (flags["color"]?.variants ?? []).map(({ id }) => id);

const after = (saved: SavedFlags, step: Step) =>
  apply(saved, step, { at, person: editor })?.next ?? saved;

const append = (count: number) =>
  changeFlag(color, (flag) => ({
    ...flag,
    variants: [...flag.variants, ...numbered(count, "more")],
  }))("color");

describe(serve, () => {
  it("takes away the oldest value, and makes the same id for it again", () => {
    const full = withVariants(numbered(most - 2, "old"));
    const next = after(full, serveColor("new"));
    const again = after(next, serveColor("red"));

    expect(idsOf(next)).toStrictEqual(["grey", ...idsOf(full).slice(2), "new"]);

    expect(idsOf(again)).toStrictEqual([
      "grey",
      ...idsOf(full).slice(3),
      "new",
      "red",
    ]);
  });

  it("keeps the value that it gives everyone, even if that is the oldest", () => {
    const withoutGrey = changeFlag(color, (flag) => ({
      ...flag,
      offVariant: "red",
      variants: [...flag.variants.slice(1), ...numbered(most - 1, "old")],
    }))("color");

    const full = savedAfter(serveColor("red"), withoutGrey);

    expect(idsOf(after(full, serveColor("red")))).toStrictEqual([
      "red",
      ...idsOf(full).slice(2),
      "grey",
    ]);
  });

  it.each([most - 3, most - 10])(
    "keeps every value while the flag has room, with %i old ones",
    (count) => {
      const withRoom = withVariants(numbered(count, "old"));

      expect(idsOf(after(withRoom, serveColor("new")))).toStrictEqual([
        ...idsOf(withRoom),
        "new",
      ]);
    }
  );

  it("makes room too if each value looks like the id of another one", () => {
    let saved = savedAfter(serveColor("not an id"));

    for (const { value } of numbered(most + 10, "value")) {
      saved = after(saved, serveColor(value));
    }

    expect(idsOf(saved)).toHaveLength(most);

    expect(servedTo(saved, color, { key: "ada" })).toBe(`value-${most + 9}`);
  });

  it("keeps a value with an id that a person chose", () => {
    const full = withVariants([
      { id: "winter", value: "blue" },
      ...numbered(most - 3, "old"),
    ]);

    const saved = after(after(full, serveColor("new")), serveColor("newer"));

    expect(idsOf(saved)).toStrictEqual([
      "grey",
      "winter",
      ...idsOf(full).slice(4),
      "new",
      "newer",
    ]);
  });

  it("fails if it may take away nothing, and says what to do", () => {
    const chosen = numbered(most - 1, "old").map(({ value }, index) => ({
      id: `choice-${index}`,
      value,
    }));

    const full = withVariants(chosen, savedAfter(serveColor("grey")));

    expect(() => after(full, serveColor("new"))).toThrow(
      "flags.color.variants has more than 50 variants. Use `changeFlag` to remove those that nothing uses"
    );

    expect(
      servedTo(after(full, serveColor("old-7")), color, { key: "ada" })
    ).toBe("old-7");
  });

  it("does not let a flag grow that already has more", () => {
    const old = withVariants(numbered(58, "old"));
    const next = after(old, serveColor("new"));

    expect(idsOf(next)).toStrictEqual(["grey", ...idsOf(old).slice(2), "new"]);
  });
});

describe(changeFlag, () => {
  it("refuses the 51st variant", () => {
    const saved = savedAfter(serveColor("red"));

    expect(idsOf(after(saved, append(most - 2)))).toHaveLength(most);

    expect(() => after(saved, append(most - 1))).toThrow(
      "flags.color.variants has more than 50 variants"
    );
  });

  it("changes a flag that already has more, as long as it gets no more", () => {
    const old = withVariants(numbered(58, "old"));

    const replaceOne = changeFlag(color, (flag) => ({
      ...flag,
      variants: [...flag.variants.slice(0, -1), { id: "x", value: "x" }],
    }))("color");

    expect(idsOf(after(old, replaceOne))).toStrictEqual([
      ...idsOf(old).slice(0, -1),
      "x",
    ]);

    expect(() => after(old, append(1))).toThrow(
      "flags.color.variants has more than 60 variants"
    );
  });
});
