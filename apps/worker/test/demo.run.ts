import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { owner, password, settings, startApp } from "./setup/app.ts";
import { addExample } from "./setup/example.ts";

const port = 8930;
const address = `http://localhost:${port}`;

NodeRuntime.runMain(
  Effect.gen(function* () {
    const app = yield* startApp({ ...settings, APP_URL: address }, { port });

    yield* addExample(app);

    yield* Console.log(
      `Open ${address} and sign in as ${owner.email} with "${Redacted.value(password)}".`
    );

    return yield* Effect.never;
  }).pipe(Effect.scoped, Effect.provide(NodeHttpClient.layerUndici))
);
