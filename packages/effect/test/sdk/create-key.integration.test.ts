import { assert, it } from "@effect/vitest";
import { Management } from "@louver/effect/management";
import { Name } from "@louver/effect/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { App, shop } from "#test/setup/shop.ts";

it.effect("a key has the kind of its reader and a name to find it again", () =>
  Effect.gen(function* () {
    const { environmentByKey, sdkKeys } = yield* Management;

    const ofService = yield* Management.createSdkKey("server", "Mail service");
    const ofBrowser = yield* Management.createSdkKey("client");

    const environment = yield* environmentByKey(shop);
    const keys = yield* sdkKeys.list(environment);

    assert.match(Redacted.value(ofService), /^louver_server_/u);

    assert.match(Redacted.value(ofBrowser), /^louver_client_/u);

    assert.deepStrictEqual(
      Arr.map(keys, ({ kind, name }) => ({ kind, name })),
      [
        { kind: "server", name: Name.make("Mail service") },
        { kind: "client", name: Name.make("client") },
      ]
    );
  }).pipe(Effect.provide(App))
);
