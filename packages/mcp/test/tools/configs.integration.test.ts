import { assert, it } from "@effect/vitest";
import type { FlagDefinition } from "@louver/effect";
import { Management } from "@louver/effect/management";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";

import { App, awaitServed, production } from "#test/setup/app.ts";
import { connect } from "#test/setup/client.ts";

const color = {
  default: "none",
  key: "color",
  parse: (value) => (Predicate.isString(value) ? value : undefined),
} satisfies FlagDefinition<string>;

const ref = { flag: "color", project: "shop" };
const place = { ...ref, ...production };

const newColor = {
  defaultVariants: { off: "red", on: "blue" },
  key: "color",
  project: "shop",
  variants: [
    { id: "red", value: "red" },
    { id: "blue", value: "blue" },
  ],
};

const changed =
  "Somebody changed this after you read it, so nothing was saved. Read it again, check that your change still fits, and call the tool again.";

const config = {
  fallthrough: { type: "variant", variant: "red" },
  offVariant: "red",
  on: true,
  rules: [],
  targets: [{ keys: ["ada"], kind: "user", variant: "blue" }],
};

it.live("a flag that is turned on or off changes in the app", () =>
  Effect.gen(function* () {
    const { call, versionsOf } = yield* connect("editor");

    yield* call("create_flag", newColor);

    yield* awaitServed(color, "bob", "red");

    const on = yield* call("turn_flag", { ...place, on: true });

    yield* awaitServed(color, "bob", "blue");

    const { config: whileOn } = yield* versionsOf(ref);
    const again = yield* call("turn_flag", { ...place, on: true });
    const off = yield* call("turn_flag", { ...place, on: false });

    yield* awaitServed(color, "bob", "red");

    const { config: whileOff } = yield* versionsOf(ref);

    assert.deepStrictEqual(on, { result: { on: true, version: whileOn } });

    assert.deepStrictEqual(again, on);

    assert.deepStrictEqual(off, { result: { on: false, version: whileOff } });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a saved configuration reaches the app and the history", () =>
  Effect.gen(function* () {
    const { call, versionsOf } = yield* connect("editor");

    yield* call("create_flag", newColor);

    const { config: expectedVersion } = yield* versionsOf(ref);

    const saved = yield* call("save_flag_config", {
      ...place,
      config,
      expectedVersion,
    });

    const { config: version } = yield* versionsOf(ref);

    yield* awaitServed(color, "ada", "blue");

    yield* awaitServed(color, "bob", "red");

    assert.deepStrictEqual(saved, { result: { version } });

    const savedFlag = yield* call("get_flag", ref);

    assert.deepNestedInclude(savedFlag, {
      "result.environments": [{ environment: "production", config, version }],
    });

    const history = yield* call("flag_history", place);

    assert.deepNestedInclude(history, {
      "result.revisions[0].actorId": "editor",
      "result.revisions[0].config": config,
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a change of a replaced flag or environment is refused", () =>
  Effect.gen(function* () {
    const { call, versionsOf } = yield* connect("editor");
    const { environmentByKey, environments } = yield* Management;

    const saveConfig = (expectedVersion: string) =>
      call("save_flag_config", { ...place, config, expectedVersion });

    yield* call("create_flag", newColor);

    const old = yield* versionsOf(ref);

    yield* call("delete_flag", ref);

    yield* call("create_flag", newColor);

    const current = yield* versionsOf(ref);

    const inNewFlag = yield* saveConfig(old.config);

    const ofNewFlag = yield* call("update_flag", {
      ...ref,
      expectedVersion: old.flag,
      name: "Stale",
    });

    const oldEnvironment = yield* environmentByKey(production);

    yield* environments.delete(oldEnvironment);

    yield* environmentByKey(production);

    const inNewEnvironment = yield* saveConfig(current.config);

    assert.deepStrictEqual(inNewFlag, { refused: changed });

    assert.deepStrictEqual(ofNewFlag, { refused: changed });

    assert.deepStrictEqual(inNewEnvironment, { refused: changed });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a configuration is stale after a change of the default variants", () =>
  Effect.gen(function* () {
    const { call, versionsOf } = yield* connect("editor");

    yield* call("create_flag", newColor);

    const { config: expectedVersion, flag } = yield* versionsOf(ref);

    yield* call("update_flag", {
      ...ref,
      defaultVariants: { off: "blue", on: "red" },
      expectedVersion: flag,
    });

    const stale = yield* call("save_flag_config", {
      ...place,
      config,
      expectedVersion,
    });

    assert.deepStrictEqual(stale, { refused: changed });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a stale or invalid configuration changes nothing and says why", () =>
  Effect.gen(function* () {
    const { call, versionsOf } = yield* connect("editor");

    yield* call("create_flag", newColor);

    const { config: staleVersion } = yield* versionsOf(ref);

    yield* call("turn_flag", { ...place, on: true });

    const { config: expectedVersion } = yield* versionsOf(ref);
    const before = yield* call("get_flag", ref);

    const stale = yield* call("save_flag_config", {
      ...place,
      config,
      expectedVersion: staleVersion,
    });

    const invalid = yield* call("save_flag_config", {
      ...place,
      config: {
        ...config,
        fallthrough: {
          kind: "user",
          split: [{ variant: "blue", weight: 10 }],
          type: "rollout",
        },
        offVariant: "green",
      },
      expectedVersion,
    });

    assert.deepStrictEqual(stale, {
      refused: changed,
    });

    assert.deepStrictEqual(invalid, {
      refused: Arr.join(
        [
          "The input is not valid, so nothing was saved. Correct these fields and call the tool again:",
          "- fallthrough.split: weights add up to 10, not 100000",
        ],
        "\n"
      ),
    });

    const afterRefusals = yield* call("get_flag", ref);

    assert.deepStrictEqual(afterRefusals, before);
  }).pipe(Effect.scoped, Effect.provide(App))
);
