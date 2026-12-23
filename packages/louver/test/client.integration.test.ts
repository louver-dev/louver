import { assert, it } from "@effect/vitest";
import * as Client from "@louver/client";
import { Effect, Redacted } from "effect";
import { HttpServer } from "effect/http";
import { Flags } from "louver";

import { Louver, createKey } from "./setup/server.ts";
import { awaitValue, color, createColor, turnOn } from "./setup/shop.ts";

it.live("a browser follows the flags of its user", () =>
  Effect.gen(function* () {
    const { deleteKey, sdkKey } = yield* createKey("client");
    const ref = yield* createColor({ clientSide: true });
    const flags = yield* Flags;
    const url = yield* HttpServer.addressFormattedWith(Effect.succeed);

    yield* awaitValue(flags.changes(color), "red");

    const initial = yield* flags.forClient;
    const refused = Promise.withResolvers<Error>();

    const client = yield* Effect.acquireRelease(
      Effect.sync(() =>
        Client.createClient({
          context: { user: { key: "bob" } },
          onError: refused.resolve,
          sdkKey: Redacted.value(sdkKey),
          initial,
          url,
        })
      ),
      ({ close }) => Effect.sync(close)
    );

    const changed = Promise.withResolvers<string>();

    client.subscribe(color, changed.resolve);

    const atOnce = client.get(color);

    yield* turnOn(ref);

    const ofBob = yield* Effect.promise(() => changed.promise);

    yield* Effect.promise(() => client.identify({ user: { key: "ada" } }));

    const ofAda = client.get(color);

    yield* deleteKey;

    const { name } = yield* Effect.promise(() => refused.promise);

    assert.strictEqual(atOnce, "red");
    assert.strictEqual(ofBob, "blue");
    assert.strictEqual(ofAda, "red");
    assert.strictEqual(name, "RefusedError");
  }).pipe(Effect.scoped, Effect.provide(Louver))
);
