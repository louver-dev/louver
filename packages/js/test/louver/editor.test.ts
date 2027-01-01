import { nothingSaved } from "@louver/core/saved";
import type { Louver } from "@louver/js";
import { Flag, createLouver } from "@louver/js";
import { ForbiddenError } from "@louver/js/errors";
import { describe, expect, it } from "vite-plus/test";

import { createMemory, editor } from "#test/setup/memory.ts";

const checkout = Flag.boolean("checkout");

const theme = Flag.oneOf("theme", {
  default: "light",
  values: ["light", "dark"],
});

const ada = { user: { key: "ada", plan: "pro" } };

const startShop = () => {
  const { changes, database } = createMemory();
  const louver = createLouver({ database });

  return { changes, louver, people: louver.as(editor) };
};

const mistakes = (louver: Louver) => [
  // @ts-expect-error The default value is not in the list.
  Flag.oneOf("theme", { default: "blue", values: ["light", "dark"] }),
  // @ts-expect-error The flag has no such value.
  louver.as(editor).serve(theme, "blue"),
  // @ts-expect-error Only a flag with true and false can be on.
  louver.as(editor).turnOn(theme),
  // @ts-expect-error Nobody knows who changes the flag.
  louver.as().turnOn(checkout),
  // @ts-expect-error This role does not exist.
  louver.as({ id: "17", role: "owner" }),
];

describe("a person", () => {
  it("turns a flag on for a group, and off for everyone", async () => {
    const { louver, people } = startShop();

    await people.turnOn(checkout, { where: { plan: "pro" } });

    await expect(louver.get(checkout, ada)).resolves.toBe(true);

    await expect(louver.get(checkout)).resolves.toBe(false);

    await people.turnOff(checkout);

    await expect(louver.get(checkout, ada)).resolves.toBe(false);
  });

  it("keeps the rules of a flag that is off", async () => {
    const { people } = startShop();

    await people.turnOn(checkout, { where: { plan: "pro" } });

    const before = await people.read();

    await people.turnOff(checkout);

    await expect(people.read()).resolves.toStrictEqual({
      ...before,
      flags: { checkout: { ...before.flags["checkout"], on: false } },
      version: 2,
    });
  });

  it("chooses other users for the percentage of each flag", async () => {
    const { people } = startShop();

    await people.turnOn(checkout, { percent: 20 });

    await people.serve(theme, "dark", { percent: 20 });

    const { flags } = await people.read();

    const salts = Object.values(flags).map(({ salt }) => salt);

    expect(new Set(salts).size).toBe(2);
  });

  it("serves another value to single users, and deletes the flag", async () => {
    const { louver, people } = startShop();

    await people.serve(theme, "dark", { users: ["ada"] });

    await expect(louver.get(theme, ada)).resolves.toBe("dark");

    await expect(louver.get(theme)).resolves.toBe("light");

    await people.deleteFlag(theme);

    await expect(louver.get(theme, ada)).resolves.toBe("light");
  });

  it("uses a segment in a rule, and can delete it only without the rule", async () => {
    const { louver, people } = startShop();

    await people.changeSegment("testers", (segment) => ({
      ...segment,
      included: [{ keys: ["ada"], kind: "user" }],
    }));

    await people.turnOn(checkout, { users: [] });

    await people.changeFlag(checkout, (flag) => ({
      ...flag,
      rules: [
        {
          conditions: [{ negate: false, segment: "testers", type: "segment" }],
          id: "testers",
          serve: { type: "variant", variant: "on" },
        },
      ],
    }));

    await expect(louver.get(checkout, ada)).resolves.toBe(true);

    await expect(people.deleteSegment("testers")).rejects.toThrow(
      'segment "testers" does not exist'
    );

    await people.deleteFlag("checkout");

    await people.deleteSegment("testers");

    await expect(people.read()).resolves.toMatchObject({
      flags: {},
      segments: {},
    });
  });

  it("needs the right role to change a flag, but every role can read", async () => {
    const { changes, louver } = startShop();
    const viewer = louver.as({ id: "18", role: "viewer" });

    await expect(viewer.turnOn(checkout)).rejects.toThrow(ForbiddenError);

    await expect(viewer.read()).resolves.toStrictEqual(nothingSaved);

    expect(changes).toStrictEqual([]);
  });

  it("reads the flags without the hashes of the SDK keys", async () => {
    const visible = {
      createdAt: "2027-01-01T09:30:00.000Z",
      kind: "server",
      lastCharacters: "0a1B",
      name: "Shop",
    } as const;

    const { database } = createMemory({
      ...nothingSaved,
      sdkKeys: { "key-1": { ...visible, hash: "0".repeat(64) } },
      version: 1,
    });

    const { sdkKeys } = await createLouver({ database }).as(editor).read();

    expect(sdkKeys).toStrictEqual({ "key-1": visible });
  });
});

describe("the flags that a person reads", () => {
  it("are a copy", async () => {
    const { louver, people } = startShop();

    await people.turnOn(checkout);

    await louver.get(checkout);

    const { flags } = await people.read();

    for (const { variants } of Object.values(flags)) {
      for (const variant of variants) {
        Object.assign(variant, { value: false });
      }
    }

    await expect(louver.get(checkout)).resolves.toBe(true);
  });
});

describe("TypeScript", () => {
  it("reports a wrong default value, a wrong value and a change without a person", () => {
    expect(mistakes).toBeTypeOf("function");
  });
});
