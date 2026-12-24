import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { sdkKey } from "./sdk-key.ts";
import { setup } from "./setup.ts";

NodeRuntime.runMain(
  Command.make("louver").pipe(
    Command.withSubcommands([setup, sdkKey]),
    Command.run({ version: "0.0.0" }),
    Effect.scoped,
    Effect.provide([NodeServices.layer, NodeHttpClient.layerUndici])
  )
);
