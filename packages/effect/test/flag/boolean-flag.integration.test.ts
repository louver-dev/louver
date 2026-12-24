import { assert, it } from "@effect/vitest";
import { Flag, Flags } from "@louver/effect";
import { Management } from "@louver/effect/management";
import * as Effect from "effect/Effect";

import { App, awaitValue, shop } from "../setup/shop.ts";

const checkout = Flag.boolean("checkout", { default: true });

it.effect("a boolean flag with a key that is not valid fails", () =>
  Effect.gen(function* () {
    const { createBooleanFlag, environmentByKey } = yield* Management;
    const { projectId } = yield* environmentByKey(shop);

    const { _tag } = yield* Effect.flip(
      createBooleanFlag({ key: "new checkout", projectId })
    );

    assert.strictEqual(_tag, "SchemaError");
  }).pipe(Effect.provide(App))
);

it.live("a boolean flag is off, and true once it is turned on", () =>
  Effect.gen(function* () {
    const flags = yield* Flags;
    const management = yield* Management;
    const ref = yield* management.environmentByKey(shop);

    const { id: flagId, name } = yield* management.createBooleanFlag({
      ...ref,
      clientSide: true,
      key: checkout.key,
    });

    yield* awaitValue(flags.changes(checkout), false);

    const { config, revision } = yield* management.flags.getConfig({
      ...ref,
      flagId,
    });

    yield* management.flags.saveConfig({
      ...ref,
      config: { ...config, on: true },
      expectedRevision: revision,
      flagId,
    });

    yield* awaitValue(flags.changes(checkout), true);

    const { flags: ofClient } = yield* flags.forClient;

    assert.strictEqual(name, checkout.key);

    assert.deepStrictEqual(ofClient, { checkout: true });
  }).pipe(Effect.provide(App))
);
