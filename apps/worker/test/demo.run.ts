import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { EntityKeySchema } from "@louver/contracts/key";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import {
  owner,
  password,
  setUpOwner,
  settings,
  startApp,
} from "./setup/app.ts";

const port = 8930;
const address = `http://localhost:${port}`;

const named = (key: string, name: string) => ({
  key: EntityKeySchema.make(key),
  name: NameSchema.make(name),
});

const onAndOff = {
  defaultVariants: { off: "off", on: "on" },
  variants: [
    { id: "on", value: true },
    { id: "off", value: false },
  ],
} as const;

const flags = [
  named("express-delivery", "Express delivery"),
  named("gift-cards", "Gift cards"),
  named("new-checkout", "New checkout"),
];

NodeRuntime.runMain(
  Effect.gen(function* () {
    const app = yield* startApp({ ...settings, APP_URL: address }, { port });
    const { rpc } = yield* setUpOwner(app);

    const { id: projectId } = yield* rpc(
      "projects.create",
      named("kiosk", "Kiosk")
    );

    yield* rpc("environments.create", {
      projectId,
      ...named("production", "Production"),
    });

    yield* rpc("environments.create", {
      projectId,
      ...named("staging", "Staging"),
    });

    yield* Effect.forEach(
      flags,
      (flag) =>
        rpc("flags.create", {
          projectId,
          ...flag,
          ...onAndOff,
          clientSide: true,
          description: DescriptionSchema.make(""),
          maintainerId: null,
          tags: [],
        }),
      { concurrency: 1 }
    );

    yield* Console.log(
      `Open ${address} and sign in as ${owner.email} with "${Redacted.value(password)}".`
    );

    return yield* Effect.never;
  }).pipe(Effect.scoped, Effect.provide(NodeHttpClient.layerUndici))
);
