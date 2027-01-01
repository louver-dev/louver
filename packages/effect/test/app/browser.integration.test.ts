import { assert, it } from "@effect/vitest";
import { Flags } from "@louver/effect";
import * as Client from "@louver/js";
import { RefusedError } from "@louver/js/errors";
import * as Effect from "effect/Effect";
import * as HttpServer from "effect/http/HttpServer";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";

import { Server, createKey } from "#test/setup/server.ts";
import {
  awaitValue,
  color,
  createColor,
  turnOnExceptForAda,
} from "#test/setup/shop.ts";

it.live("a browser follows the flags of its user", () =>
  Effect.gen(function* () {
    const { deleteKey, sdkKey } = yield* createKey("client");
    const ref = yield* createColor({ clientSide: true });
    const flags = yield* Flags;
    const url = yield* HttpServer.addressFormattedWith(Effect.succeed);

    yield* awaitValue(flags.changes(color), "red");

    const initial = yield* flags.forClient;
    const errors = yield* Queue.unbounded<Error>();

    const client = yield* Effect.acquireRelease(
      Effect.sync(() =>
        Client.createClient({
          context: { user: { key: "bob" } },
          onError: (error) => {
            Queue.offerUnsafe(errors, error);
          },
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

    yield* turnOnExceptForAda(ref);

    const ofBob = yield* Effect.promise(() => changed.promise);

    yield* Effect.promise(() => client.identify({ user: { key: "ada" } }));

    const ofAda = client.get(color);

    yield* deleteKey;

    const lost = yield* Queue.take(errors);
    const refused = yield* Queue.take(errors);

    assert.strictEqual(atOnce, "red");

    assert.strictEqual(ofBob, "blue");

    assert.strictEqual(ofAda, "red");

    assert.notInstanceOf(lost, RefusedError);

    assert.instanceOf(refused, RefusedError);
  }).pipe(Effect.scoped, Effect.provide(Server))
);
