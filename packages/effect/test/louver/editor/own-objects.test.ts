import { assert, describe, it } from "@effect/vitest";
import type * as Louver from "@louver/effect/Louver";
import * as LouverError from "@louver/effect/LouverError";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { checkout, createMemory, startServer } from "#test/setup/app.ts";

const toJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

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
  readonly call: (
    admin: Louver.Editor
  ) => ReturnType<Louver.Editor["turnOn"] | Louver.Editor["createSdkKey"]>;
}[] = [
  {
    what: "an option",
    call: (admin) => {
      const options = { users: ["first"] };
      const change = admin.turnOn(checkout, options);

      options.users = ["later"];

      return change;
    },
  },
  {
    what: "the list of users",
    call: (admin) => {
      const users = ["first"];
      const change = admin.turnOn(checkout, { users });

      users[0] = "later";

      return change;
    },
  },
  {
    what: "a group",
    call: (admin) => {
      const group = { plan: "first" };
      const change = admin.turnOn(checkout, { where: group });

      group.plan = "later";

      return change;
    },
  },
  {
    what: "the list of groups",
    call: (admin) => {
      const where = [{ plan: "first" }];
      const change = admin.turnOn(checkout, { where });

      where.push({ plan: "later" });

      return change;
    },
  },
  {
    what: "a list of values in a group",
    call: (admin) => {
      const plan = ["first"];
      const change = admin.turnOn(checkout, { where: { plan } });

      plan.push("later");

      return change;
    },
  },
  {
    what: "the value",
    call: (admin) => {
      const plan = { name: "first" };

      const change = admin.serve(plans, { most: [plan] });

      plan.name = "later";

      return change;
    },
  },
  {
    what: "the default value, with `serve`",
    call: (admin) => {
      const flag = planOf("other");
      const change = admin.serve(flag, { plan: "first" });

      flag.default.plan = "later";

      return change;
    },
  },
  {
    what: "the default value, with `changeFlag`",
    call: (admin) => {
      const flag = planOf("first");
      const change = admin.changeFlag(flag, (before) => before);

      flag.default.plan = "later";

      return change;
    },
  },
  {
    what: "the key of the flag",
    call: (admin) => {
      const flag = { ...checkout, key: "first" };
      const change = admin.turnOff(flag);

      flag.key = "later";

      return change;
    },
  },
  {
    what: "the name of an SDK key",
    call: (admin) => {
      const key = { kind: "client", name: "first" } as const;
      const own = { ...key };
      const change = admin.createSdkKey(own);

      Object.assign(own, { name: "later" });

      return change;
    },
  },
];

describe("an app that changes its own object before the effect runs", () => {
  it.effect.each(calls)("does not change the call: $what", ({ call }) =>
    Effect.gen(function* () {
      const { changes, database } = createMemory();
      const { as } = yield* startServer(database);

      yield* call(as({ id: "1", role: "admin" }));

      const saved = yield* Effect.flatMap(database.load, toJson);

      assert.lengthOf(changes, 1);

      assert.include(saved, "first");

      assert.notInclude(saved, "later");
    })
  );

  it.effect("deletes the flag that it named", () =>
    Effect.gen(function* () {
      const { database } = createMemory();
      const { as } = yield* startServer(database);
      const admin = as({ id: "1", role: "admin" });
      const flag = { ...checkout };
      const deletion = admin.deleteFlag(flag);

      flag.key = "later";

      yield* admin.turnOn(checkout);

      yield* deletion;

      const saved = yield* database.load;

      assert.deepStrictEqual(saved?.flags, {});
    })
  );
});

describe("a person whose object the app changes", () => {
  it.effect("keeps the id and the role from the moment of `as`", () =>
    Effect.gen(function* () {
      const { changes, database } = createMemory();
      const { as } = yield* startServer(database);
      const person = { id: "first", role: "editor" } as const;
      const own = { ...person };
      const people = as(own);

      Object.assign(own, { id: "later", role: "viewer" });

      yield* people.turnOn(checkout);

      assert.strictEqual(changes[0]?.by, "first");
    })
  );

  it.effect("cannot do more because of a role that comes later", () =>
    Effect.gen(function* () {
      const { changes, database } = createMemory();
      const { as } = yield* startServer(database);
      const person = { id: "18", role: "viewer" } as const;
      const own = { ...person };
      const change = as(own).turnOn(checkout);

      Object.assign(own, { role: "admin" });

      const error = yield* Effect.flip(change);

      assert.instanceOf(error, LouverError.Forbidden);

      assert.lengthOf(changes, 0);
    })
  );
});

describe("an effect that runs twice", () => {
  it.effect("chooses other users for a flag that it creates again", () =>
    Effect.gen(function* () {
      const { database } = createMemory();
      const { as } = yield* startServer(database);
      const people = as({ id: "17", role: "editor" });
      const change = people.turnOn(checkout, { percent: 50 });

      yield* change;

      const first = yield* database.load;

      yield* people.deleteFlag(checkout);

      yield* change;

      const second = yield* database.load;

      assert.notStrictEqual(
        first?.flags["checkout"]?.salt,
        second?.flags["checkout"]?.salt
      );
    })
  );

  it.effect("creates two SDK keys with different secrets", () =>
    Effect.gen(function* () {
      const { database } = createMemory();
      const { as } = yield* startServer(database);
      const admin = as({ id: "1", role: "admin" });
      const creation = admin.createSdkKey({ kind: "client", name: "Web" });
      const first = yield* creation;
      const second = yield* creation;
      const { sdkKeys } = yield* admin.read;

      assert.notStrictEqual(Redacted.value(first), Redacted.value(second));

      assert.lengthOf(Record.keys(sdkKeys), 2);
    })
  );

  it.effect("cannot delete an SDK key that is gone", () =>
    Effect.gen(function* () {
      const { database } = createMemory();
      const { as } = yield* startServer(database);
      const admin = as({ id: "1", role: "admin" });

      yield* admin.createSdkKey({ kind: "client", name: "Web" });

      const { sdkKeys } = yield* admin.read;
      const [id = ""] = Record.keys(sdkKeys);
      const deletion = admin.deleteSdkKey(id);

      yield* deletion;

      const error = yield* Effect.flip(deletion);

      assert.instanceOf(error, LouverError.InvalidChange);
    })
  );
});
