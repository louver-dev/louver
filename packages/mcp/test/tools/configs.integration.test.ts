import { assert, it } from "@effect/vitest";
import { Effect, Predicate } from "effect";
import type { FlagDefinition } from "louver";

import { App, awaitServed, production } from "#test/app.ts";
import { connect } from "#test/client.ts";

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

const config = {
  fallthrough: { type: "variant", variant: "red" },
  offVariant: "red",
  on: true,
  rules: [],
  targets: [{ keys: ["ada"], kind: "user", variant: "blue" }],
};

it.live("a flag that is turned on or off changes in the app", () =>
  Effect.gen(function* () {
    const { call } = yield* connect("editor");

    yield* call("create_flag", newColor);
    yield* awaitServed(color, "bob", "red");

    const on = yield* call("turn_flag", { ...place, on: true });

    yield* awaitServed(color, "bob", "blue");

    const again = yield* call("turn_flag", { ...place, on: true });
    const off = yield* call("turn_flag", { ...place, on: false });

    yield* awaitServed(color, "bob", "red");

    assert.deepStrictEqual(on, { result: { on: true, revision: 1 } });
    assert.deepStrictEqual(again, on);
    assert.deepStrictEqual(off, { result: { on: false, revision: 2 } });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a saved configuration reaches the app and the history", () =>
  Effect.gen(function* () {
    const { call } = yield* connect("editor");

    yield* call("create_flag", newColor);

    const saved = yield* call("save_flag_config", {
      ...place,
      config,
      expectedRevision: 0,
    });

    yield* awaitServed(color, "ada", "blue");
    yield* awaitServed(color, "bob", "red");

    assert.deepStrictEqual(saved, { result: { revision: 1 } });
    assert.deepNestedInclude(yield* call("get_flag", ref), {
      "result.environments": [
        { config, environment: "production", revision: 1 },
      ],
    });
    assert.deepNestedInclude(yield* call("flag_history", place), {
      "result.revisions[0].actorId": "editor",
      "result.revisions[0].config": config,
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a stale or invalid configuration changes nothing and says why", () =>
  Effect.gen(function* () {
    const { call } = yield* connect("editor");

    yield* call("create_flag", newColor);
    yield* call("turn_flag", { ...place, on: true });

    const before = yield* call("get_flag", ref);

    const stale = yield* call("save_flag_config", {
      ...place,
      config,
      expectedRevision: 0,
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
      expectedRevision: 1,
    });

    assert.deepStrictEqual(stale, {
      refused:
        "The current revision is 1, not the one that this change starts from, so nothing was saved. Call get_flag, check that your change still fits, and call the tool again.",
    });
    assert.deepStrictEqual(invalid, {
      refused: [
        "The input is not valid, so nothing was saved. Correct these fields and call the tool again:",
        "- fallthrough.split: weights add up to 10, not 100000",
      ].join("\n"),
    });
    assert.deepStrictEqual(yield* call("get_flag", ref), before);
  }).pipe(Effect.scoped, Effect.provide(App))
);
