import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Flag, Flags } from "louver";
import * as Embedded from "louver/embedded";
import { Management } from "louver/management";
import * as Sqlite from "louver/sqlite/node";

import { awaitValue, shop } from "./setup/shop.ts";

const App = Embedded.layer(shop).pipe(
  Layer.provideMerge(Management.layer),
  Layer.provideMerge(Sqlite.layerFromFile(":memory:"))
);

const checkout = Flag.boolean("checkout", { default: true });

it.live("a boolean flag is off, and true once it is turned on", () =>
  Effect.gen(function* () {
    const flags = yield* Flags;
    const management = yield* Management;
    const ref = yield* management.environmentByKey(shop);

    const { id: flagId } = yield* management.createBooleanFlag({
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

    assert.deepStrictEqual(ofClient, { checkout: true });
  }).pipe(Effect.provide(App))
);
