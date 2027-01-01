import { nothingSaved } from "@louver/core/saved";
import type { Louver } from "@louver/js";
import { Flag, createLouver } from "@louver/js";
import { ForbiddenError, InvalidChangeError } from "@louver/js/errors";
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

const unusableOptions: readonly {
  readonly options: Parameters<ReturnType<Louver["as"]>["deleteUser"]>[1];
}[] = [
  // @ts-expect-error This is the kind and not an object with it.
  { options: "device" },
  // @ts-expect-error This is the list and not an object with it.
  { options: ["userId"] },
  // @ts-expect-error The name of the option is wrong.
  { options: { kinds: "device" } },
  { options: { kind: "" } },
  // @ts-expect-error This is a number and not a text.
  { options: { kind: 3 } },
  // @ts-expect-error This is nothing and not a text.
  { options: { kind: null } },
  // @ts-expect-error This is a text and not a list.
  { options: { attributes: "userId" } },
  // @ts-expect-error This is nothing and not a list.
  { options: { attributes: null } },
  // @ts-expect-error This is nothing, for example because a setting is missing.
  { options: null },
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

describe("an admin", () => {
  it("deletes a user, and learns which rules may still mean the user", async () => {
    const { changes, louver, people } = startShop();
    const admin = louver.as({ id: "1", role: "admin" });

    await people.turnOn(checkout, {
      users: ["4711"],
      where: [{ userId: ["4711", "4712"] }, { level: "4711" }],
    });

    await expect(people.deleteUser("4711")).rejects.toThrow(ForbiddenError);

    const found = { key: "checkout", kind: "user", what: "flag" } as const;

    await expect(admin.deleteUser("4711")).resolves.toStrictEqual([
      { ...found, attribute: "userId" },
      { ...found, attribute: "level" },
    ]);

    await expect(
      admin.deleteUser("4711", { attributes: ["userId"] })
    ).resolves.toStrictEqual([{ ...found, attribute: "level" }]);

    await expect(admin.deleteUser("4711")).resolves.toStrictEqual([
      { ...found, attribute: "level" },
    ]);

    await admin.deleteUser("4711", { attributes: ["level"] });

    expect(JSON.stringify([await admin.read(), changes])).not.toContain("4711");
  });

  it("deletes the key of another kind, and learns about a rule that another server added in the meantime", async () => {
    const { database } = createMemory();
    const people = createLouver({ database }).as(editor);

    const interruptions = [
      async () => {
        await people.turnOn(checkout, { where: { level: "4711" } });
      },
    ];

    const louver = createLouver({
      database: {
        load: database.load,
        save: async (next, change) => {
          await Promise.all(
            interruptions.splice(0).map(async (interrupt) => {
              await interrupt();
            })
          );

          return await database.save(next, change);
        },
      },
    });

    await people.changeSegment("testers", (segment) => ({
      ...segment,
      included: [
        { keys: ["4711"], kind: "user" },
        { keys: ["4711"], kind: "device" },
      ],
      rules: [
        {
          conditions: [
            {
              attribute: "key",
              kind: "device",
              negate: false,
              test: { operator: "contains", values: ["4711"] },
              type: "attribute",
            },
          ],
        },
      ],
    }));

    await expect(
      louver
        .as({ id: "1", role: "admin" })
        .deleteUser("4711", { kind: "device" })
    ).resolves.toStrictEqual([
      { attribute: "level", key: "checkout", kind: "user", what: "flag" },
      { attribute: "key", key: "testers", kind: "device", what: "segment" },
    ]);

    await expect(people.read()).resolves.toMatchObject({
      segments: {
        testers: { included: [{ keys: ["4711"], kind: "user" }] },
      },
    });
  });
});

describe("an admin who deletes a user with options that do not fit", () => {
  it.each(unusableOptions)(
    "gets an error, and nothing is deleted: $options",
    async ({ options }) => {
      const { changes, louver } = startShop();
      const admin = louver.as({ id: "1", role: "admin" });

      await admin.turnOn(checkout, {
        users: ["ada"],
        where: [{ user: "ada" }, { userId: "ada" }],
      });

      const before = await admin.read();

      await expect(admin.deleteUser("ada", options)).rejects.toThrow(
        InvalidChangeError
      );

      await expect(admin.read()).resolves.toStrictEqual(before);

      expect(changes).toHaveLength(1);
    }
  );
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
