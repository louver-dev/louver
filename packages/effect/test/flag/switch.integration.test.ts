import { assert, it } from "@effect/vitest";
import type { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import { Flag, Flags } from "@louver/effect";
import { Management, actAs } from "@louver/effect/management";
import { shortTurns } from "@louver/server/test-trace";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";

import { switchesIn } from "#effect/flag/switch.ts";
import { App, awaitValue, color, createColor, shop } from "#test/setup/shop.ts";

const checkout = Flag.boolean("checkout", { default: true });

const writers = 5;

const fromMissingSetting = (option: string) =>
  Record.fromEntries([[option, undefined]]);

const keys = Arr.makeBy(400, (index) => `user-${index}`);

const usersWithCheckout = Effect.filter(
  keys,
  (key) => Flags.get(checkout).pipe(Flags.withContext({ user: { key } })),
  { concurrency: 1 }
);

const browsersGetCheckout = Flags.forClient.pipe(
  Effect.delay("20 millis"),
  Effect.repeat({ until: ({ flags }) => flags[checkout.key] === true }),
  Effect.timeout("10 seconds")
);

const refOf = Effect.fnUntraced(function* (key: string) {
  const { environmentByKey, flags } = yield* Management;
  const ref = yield* environmentByKey(shop);
  const all = yield* flags.list(ref.projectId);

  const { id: flagId } = yield* Arr.findFirst(
    all,
    (flag) => flag.key === key
  ).pipe(Effect.fromOption);

  return { ...ref, flagId };
});

const configOf = Effect.fnUntraced(function* (key: string) {
  const { flags } = yield* Management;

  const ref = yield* refOf(key);

  return yield* flags.getConfig(ref);
});

const changeByHand = Effect.fnUntraced(function* (
  change: Partial<typeof FlagConfigSchema.Type>
) {
  const { flags } = yield* Management;
  const ref = yield* refOf(checkout.key);
  const { config, revision } = yield* flags.getConfig(ref);

  return yield* flags.saveConfig({
    ...ref,
    config: { ...config, ...change },
    expectedRevision: revision,
  });
});

const ruleByHand = {
  conditions: [],
  id: "by-hand",
  serve: { type: "variant", variant: "off" },
} as const;

it.live("a flag that does not exist is created and serves its new value", () =>
  Effect.gen(function* () {
    const atTheStart = yield* Flags.get(checkout);

    yield* Management.turnOff(checkout);

    yield* awaitValue(Flags.changes(checkout), false);

    yield* Management.turnOn(checkout);

    yield* awaitValue(Flags.changes(checkout), true);

    assert.isTrue(atTheStart);
  }).pipe(Effect.provide(App))
);

it.live("a part of the users gets a flag, and keeps it when more do", () =>
  Effect.gen(function* () {
    yield* Management.turnOn(checkout, { percent: 10, users: ["ada", "ada"] });

    yield* awaitValue(Flags.changes(checkout), false);

    const first = yield* usersWithCheckout;

    const ofAda = yield* Flags.get(checkout).pipe(
      Flags.withContext({ user: { key: "ada" } })
    );

    yield* Management.turnOn(checkout, { percent: 50 });

    const more = yield* usersWithCheckout.pipe(
      Effect.delay("20 millis"),
      Effect.repeat({ until: (users) => users.length > keys.length / 4 }),
      Effect.timeout("10 seconds")
    );

    assert.isTrue(ofAda);

    assert.isAbove(first.length, 0);

    assert.isBelow(first.length, keys.length / 4);

    assert.isBelow(more.length, keys.length);

    assert.isTrue(Arr.every(first, (user) => more.includes(user)));
  }).pipe(Effect.provide(App))
);

it.live.each([{ users: ["user-1"] }, { users: [] }])(
  "only the users in the list get a flag without a percentage: $users",
  ({ users }) =>
    Effect.gen(function* () {
      yield* Management.turnOn(checkout, { users });

      yield* awaitValue(Flags.changes(checkout), false);

      const servedUsers = yield* usersWithCheckout;

      assert.deepStrictEqual(servedUsers, users);
    }).pipe(Effect.provide(App))
);

it.live("a flag that is new in Louver keeps its default value", () =>
  Effect.gen(function* () {
    yield* Management.allowBrowsers(checkout);

    yield* browsersGetCheckout;

    const afterAllowing = yield* Flags.get(checkout);

    assert.isTrue(afterAllowing);
  }).pipe(Effect.provide(App))
);

it.effect("the same call twice leaves the same configuration", () =>
  Effect.gen(function* () {
    const options = { percent: 12.5, users: ["ada"] };

    yield* Management.turnOn(checkout, options);

    const { config: first } = yield* configOf(checkout.key);

    yield* Management.turnOff(checkout);

    yield* Management.turnOn(checkout, options);

    const { config: second } = yield* configOf(checkout.key);

    assert.isTrue(Equal.equals(first, second));
  }).pipe(Effect.provide(App))
);

it.live("browsers get a flag only after an app allows it", () =>
  Effect.gen(function* () {
    yield* Management.turnOn(checkout);

    yield* awaitValue(Flags.changes(checkout), true);

    const { flags: before } = yield* Flags.forClient;

    yield* Management.allowBrowsers(checkout);

    yield* Management.allowBrowsers(checkout);

    yield* browsersGetCheckout;

    assert.deepStrictEqual(before, {});
  }).pipe(Effect.provide(App))
);

it.live("calls at the same time all succeed", () =>
  Effect.gen(function* () {
    yield* Effect.all(
      Arr.map(Arr.range(1, writers), (percent) =>
        Management.turnOn(checkout, { percent })
      ),
      { concurrency: "unbounded" }
    );

    const { revision } = yield* configOf(checkout.key);

    assert.strictEqual(revision, writers);
  }).pipe(Effect.provide(Layer.provideMerge(App, shortTurns)))
);

it.effect.each<{
  readonly change: Partial<typeof FlagConfigSchema.Type>;
  readonly name: string;
}>([
  { change: { rules: [ruleByHand] }, name: "a rule" },
  {
    change: { targets: [{ keys: ["ada"], kind: "user", variant: "off" }] },
    name: "a user who gets `false`",
  },
  {
    change: { targets: [{ keys: ["acme"], kind: "company", variant: "on" }] },
    name: "a company that gets `true`",
  },
  {
    change: {
      fallthrough: {
        kind: "company",
        split: [{ variant: "on", weight: 100_000 }],
        type: "rollout",
      },
    },
    name: "a percentage of the companies",
  },
])("$name stays until the caller asks to replace it", ({ change }) =>
  Effect.gen(function* () {
    yield* Management.turnOff(checkout);

    const { config: before } = yield* changeByHand(change);

    const failure = yield* Effect.flip(
      Management.turnOn(checkout, { percent: 10 })
    );

    const { config: after } = yield* configOf(checkout.key);

    yield* Management.turnOn(checkout, { replace: true });

    const { config: replaced } = yield* configOf(checkout.key);

    assert.strictEqual(failure._tag, "RulesWouldBeLost");

    assert.include(failure.message, checkout.key);

    assert.deepStrictEqual(after, before);

    assert.deepStrictEqual(replaced, {
      fallthrough: { type: "variant", variant: "on" },
      offVariant: "off",
      on: true,
      rules: [],
      targets: [],
    });
  }).pipe(Effect.provide(App))
);

it.effect("a rule stays that somebody saves at the same moment", () =>
  Effect.gen(function* () {
    const management = yield* Management;
    const { environmentByKey, flags } = management;

    yield* Management.turnOff(checkout);

    const saveRule = yield* changeByHand({ rules: [ruleByHand] }).pipe(
      Effect.orDie,
      Effect.provideService(Management, management),
      Effect.cached
    );

    const { turnOn } = switchesIn(
      {
        ...flags,
        saveConfig: (input) =>
          Effect.andThen(saveRule, flags.saveConfig(input)),
      },
      Effect.orDie(environmentByKey(shop))
    );

    const failure = yield* Effect.flip(turnOn(checkout));
    const { config } = yield* configOf(checkout.key);

    assert.strictEqual(failure._tag, "RulesWouldBeLost");

    assert.deepStrictEqual(config.rules, [ruleByHand]);
  }).pipe(Effect.provide(App))
);

it.effect.each([
  {
    flag: checkout,
    options: fromMissingSetting("percent"),
    reason: "SchemaError",
  },
  {
    flag: checkout,
    options: fromMissingSetting("users"),
    reason: "SchemaError",
  },
  { flag: checkout, options: { percent: 101 }, reason: "SchemaError" },
  { flag: checkout, options: { percent: Number.NaN }, reason: "SchemaError" },
  { flag: checkout, options: { users: [""] }, reason: "SchemaError" },
  {
    flag: checkout,
    options: { percent: 10, user: ["ada"] },
    reason: "SchemaError",
  },
  {
    flag: Flag.boolean("new checkout"),
    options: {},
    reason: "SchemaError",
  },
  { flag: Flag.boolean(color.key), options: {}, reason: "NotBoolean" },
])("a call that is not valid fails with $reason: $options", (call) =>
  Effect.gen(function* () {
    yield* createColor({ clientSide: false });

    const { _tag } = yield* Effect.flip(
      Management.turnOn(call.flag, call.options)
    );

    assert.strictEqual(_tag, call.reason);
  }).pipe(Effect.provide(App))
);

it.effect("a user needs the role for a change", () =>
  Effect.gen(function* () {
    const { environmentByKey } = yield* Management;
    const { projectId } = yield* environmentByKey(shop);

    const changeWith = (role: "editor" | "viewer") =>
      Management.turnOn(checkout).pipe(
        actAs({ id: "ada", roles: new Map([[projectId, role]]) })
      );

    const asViewer = yield* Effect.flip(changeWith("viewer"));

    const asStranger = yield* Management.turnOn(checkout).pipe(
      actAs({ id: "eve", roles: new Map() }),
      Effect.flip
    );

    yield* changeWith("editor");

    assert.strictEqual(asViewer._tag, "Forbidden");

    assert.strictEqual(asStranger._tag, "ProjectNotFound");
  }).pipe(Effect.provide(App))
);
