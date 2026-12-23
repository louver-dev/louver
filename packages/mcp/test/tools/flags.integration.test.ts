import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { App, production } from "#test/app.ts";
import { connect } from "#test/client.ts";

const ref = { flag: "new-checkout", project: "shop" };
const newCheckout = { key: "new-checkout", project: "shop" };

it.live("an update changes only the fields that it names", () =>
  Effect.gen(function* () {
    const { call } = yield* connect("editor");

    const created = yield* call("create_flag", {
      ...newCheckout,
      description: "The new checkout",
    });

    const updated = yield* call("update_flag", {
      ...ref,
      clientSide: true,
      expectedRevision: 1,
    });

    const flag = {
      clientSide: false,
      defaultVariants: { off: "off", on: "on" },
      description: "The new checkout",
      key: "new-checkout",
      name: "new-checkout",
      revision: 1,
      variants: [
        { id: "on", value: true },
        { id: "off", value: false },
      ],
    };

    assert.deepStrictEqual(created, { result: flag });
    assert.deepStrictEqual(updated, {
      result: { ...flag, clientSide: true, revision: 2 },
    });
    assert.deepStrictEqual(yield* call("list_flags", { project: "shop" }), {
      result: { flags: [{ ...flag, clientSide: true, revision: 2 }] },
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live("a refused change of a flag names what stands in the way", () =>
  Effect.gen(function* () {
    const { call } = yield* connect("editor");

    yield* call("create_flag", newCheckout);
    yield* call("turn_flag", { ...ref, ...production, on: true });

    const taken = yield* call("create_flag", newCheckout);

    const used = yield* call("update_flag", {
      ...ref,
      defaultVariants: { off: "off", on: "off" },
      expectedRevision: 1,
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

it.live("a deleted flag is gone", () =>
  Effect.gen(function* () {
    const { call } = yield* connect("editor");

    yield* call("create_flag", newCheckout);
    yield* call("delete_flag", ref);

    assert.deepStrictEqual(yield* call("list_flags", { project: "shop" }), {
      result: { flags: [] },
    });
  }).pipe(Effect.scoped, Effect.provide(App))
);
