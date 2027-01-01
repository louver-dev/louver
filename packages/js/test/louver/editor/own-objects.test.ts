import type { Louver } from "@louver/js";
import { Flag, createLouver } from "@louver/js";
import { ForbiddenError, InvalidChangeError } from "@louver/js/errors";
import { describe, expect, it } from "vite-plus/test";

import { createMemory } from "#test/setup/memory.ts";

type Admin = ReturnType<Louver["as"]>;

const checkout = Flag.boolean("checkout");

const planOf = (plan: string) => ({
  default: { plan },
  key: "limits",
  parse: () => ({ plan: "first" }),
});

const plans = {
  default: { most: [{ name: "other" }] },
  key: "plans",
  parse: () => ({ most: [{ name: "first" }] }),
};

const calls: readonly {
  readonly what: string;
  readonly call: (admin: Admin) => Promise<void>;
}[] = [
  {
    what: "an option",
    call: async (admin) => {
      const options = { users: ["first"] };
      const change = admin.turnOn(checkout, options);

      options.users = ["later"];

      await change;
    },
  },
  {
    what: "the list of users",
    call: async (admin) => {
      const users = ["first"];
      const change = admin.turnOn(checkout, { users });

      users[0] = "later";

      await change;
    },
  },
  {
    what: "a group",
    call: async (admin) => {
      const group = { plan: "first" };
      const change = admin.turnOn(checkout, { where: group });

      group.plan = "later";

      await change;
    },
  },
  {
    what: "the list of groups",
    call: async (admin) => {
      const where = [{ plan: "first" }];
      const change = admin.turnOn(checkout, { where });

      where.push({ plan: "later" });

      await change;
    },
  },
  {
    what: "a list of values in a group",
    call: async (admin) => {
      const plan = ["first"];
      const change = admin.turnOn(checkout, { where: { plan } });

      plan.push("later");

      await change;
    },
  },
  {
    what: "the value",
    call: async (admin) => {
      const plan = { name: "first" };

      const change = admin.serve(plans, { most: [plan] });

      plan.name = "later";

      await change;
    },
  },
  {
    what: "the default value, with `serve`",
    call: async (admin) => {
      const flag = planOf("other");
      const change = admin.serve(flag, { plan: "first" });

      flag.default.plan = "later";

      await change;
    },
  },
  {
    what: "the default value, with `changeFlag`",
    call: async (admin) => {
      const flag = planOf("first");
      const change = admin.changeFlag(flag, (before) => before);

      flag.default.plan = "later";

      await change;
    },
  },
  {
    what: "the key of the flag",
    call: async (admin) => {
      const flag = { ...checkout, key: "first" };
      const change = admin.turnOff(flag);

      flag.key = "later";

      await change;
    },
  },
  {
    what: "the name of an SDK key",
    call: async (admin) => {
      const key = { kind: "client", name: "first" } as const;
      const own = { ...key };
      const change = admin.createSdkKey(own);

      Object.assign(own, { name: "later" });

      await change;
    },
  },
];

describe("an app that changes its own object right after a call", () => {
  it.each(calls)("does not change the call: $what", async ({ call }) => {
    const { changes, database, saved } = createMemory();
    const louver = createLouver({ database });

    await call(louver.as({ id: "1", role: "admin" }));

    expect(changes).toHaveLength(1);

    expect(JSON.stringify(saved())).toContain("first");

    expect(JSON.stringify(saved())).not.toContain("later");
  });

  it("deletes the flag that it named", async () => {
    const { database, saved } = createMemory();
    const admin = createLouver({ database }).as({ id: "1", role: "admin" });
    const flag = { ...checkout };

    await admin.turnOn(checkout);

    const change = admin.deleteFlag(flag);

    flag.key = "later";

    await change;

    expect(saved()?.flags).toStrictEqual({});
  });

  it("deletes the key of the device that it named", async () => {
    const { database, saved } = createMemory();
    const admin = createLouver({ database }).as({ id: "1", role: "admin" });
    const options = { kind: "device" };

    await admin.turnOn(checkout, { users: ["ada"] });

    const before = saved();
    const change = admin.deleteUser("ada", options);

    options.kind = "user";

    await change;

    expect(saved()).toStrictEqual(before);
  });
});

describe("a wrong option", () => {
  it("rejects the promise, and throws nothing at the call", async () => {
    const { database } = createMemory();
    const admin = createLouver({ database }).as({ id: "1", role: "admin" });
    const change = admin.turnOn(checkout, { percent: 200 });
    const other = admin.serve(checkout, true, { percent: 200 });

    await expect(change).rejects.toThrow(InvalidChangeError);

    await expect(other).rejects.toThrow(InvalidChangeError);
  });
});

describe("a person whose object the app changes", () => {
  it("keeps the id and the role from the moment of `as`", async () => {
    const { changes, database } = createMemory();
    const person = { id: "first", role: "editor" } as const;
    const own = { ...person };
    const people = createLouver({ database }).as(own);

    Object.assign(own, { id: "later", role: "viewer" });

    await people.turnOn(checkout);

    expect(changes).toMatchObject([{ by: "first" }]);
  });

  it("cannot do more because of a role that comes later", async () => {
    const { changes, database } = createMemory();
    const person = { id: "18", role: "viewer" } as const;
    const own = { ...person };
    const change = createLouver({ database }).as(own).turnOn(checkout);

    Object.assign(own, { role: "admin" });

    await expect(change).rejects.toThrow(ForbiddenError);

    expect(changes).toStrictEqual([]);
  });
});
