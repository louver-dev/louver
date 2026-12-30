import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { owner, password, settings, startApp } from "#test/setup/app.ts";
import { addExample } from "#test/setup/example.ts";

NodeRuntime.runMain(
  Effect.gen(function* () {
    const port = yield* Config.Port("PORT").pipe(Config.withDefault(8930));

    const address = `http://localhost:${port}`;
    const app = yield* startApp({ ...settings, APP_URL: address }, { port });

    yield* addExample(app);

    yield* Console.log(
      `Open ${address} and sign in as ${owner.email} with "${Redacted.value(password)}".`
    );

    return yield* Effect.never;
  }).pipe(Effect.scoped, Effect.provide(NodeHttpClient.layerUndici))
);
