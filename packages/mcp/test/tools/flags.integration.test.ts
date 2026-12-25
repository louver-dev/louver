import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { App, production } from "../setup/app.ts";
import { connect } from "../setup/client.ts";

const ref = { flag: "new-checkout", project: "shop" };
const newCheckout = { key: "new-checkout", project: "shop" };

it.live("an update changes only the fields that it names", () =>
  Effect.gen(function* () {
    const { call, versionsOf } = yield* connect("editor");

    const created = yield* call("create_flag", {
      ...newCheckout,
      description: "The new checkout",
      tags: ["payment"],
    });

    const { flag: version } = yield* versionsOf(ref);

    const updated = yield* call("update_flag", {
      ...ref,
      clientSide: true,
      expectedVersion: version,
      maintainerId: "ada",
    });

    const { flag: newVersion } = yield* versionsOf(ref);

    const flag = {
      clientSide: false,
      defaultVariants: { off: "off", on: "on" },
      description: "The new checkout",
      key: "new-checkout",
      maintainerId: null,
      name: "new-checkout",
      tags: ["payment"],
      variants: [
        { id: "on", value: true },
        { id: "off", value: false },
      ],
      version,
    };

    const changed = {
      ...flag,
      clientSide: true,
      maintainerId: "ada",
      version: newVersion,
    };

    assert.deepStrictEqual(created, { result: flag });

    assert.deepStrictEqual(updated, { result: changed });

    assert.deepStrictEqual(yield* call("list_flags", { project: "shop" }), {
      result: { flags: [{ ...changed, onIn: [] }] },
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("the list says in which environments a flag is on", () =>
  Effect.gen(function* () {
    const { call } = yield* connect("admin");

    yield* call("create_environment", { key: "staging", project: "shop" });

    yield* call("create_flag", newCheckout);

    yield* call("create_flag", { ...newCheckout, key: "search" });

    yield* call("turn_flag", { ...ref, environment: "staging", on: true });

    const list = yield* call("list_flags", { project: "shop" });

    assert.deepNestedInclude(list, {
      "result.flags[0].key": "new-checkout",
      "result.flags[0].onIn": ["staging"],
      "result.flags[1].key": "search",
      "result.flags[1].onIn": [],
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a refused change of a flag names what stands in the way", () =>
  Effect.gen(function* () {
    const { call, versionsOf } = yield* connect("editor");

    yield* call("create_flag", newCheckout);

    yield* call("turn_flag", { ...ref, ...production, on: true });

    const { flag: expectedVersion } = yield* versionsOf(ref);

    const taken = yield* call("create_flag", newCheckout);

    const used = yield* call("update_flag", {
      ...ref,
      defaultVariants: { off: "off", on: "off" },
      expectedVersion,
      variants: [{ id: "off", value: false }],
    });

    assert.deepStrictEqual(taken, {
      refused:
        "This key is already in use, so nothing was created. Choose another key, or use what already has this key.",
    });

    assert.deepStrictEqual(used, {
      refused:
        'Environments still use variants that you want to remove, so nothing was saved: "on" in the environment "production". Change their configurations with save_flag_config first, then call this tool again.',
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);
