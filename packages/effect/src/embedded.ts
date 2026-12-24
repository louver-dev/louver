import { Environments } from "@louver/server/environments";
import { Projects } from "@louver/server/projects";
import { Rulesets } from "@louver/server/rulesets";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";

import { Flags } from "./flag/flags.ts";
import type { WaitOptions } from "./flag/reader.ts";
import { flagsFrom } from "./flag/reader.ts";
import type { EnvironmentKeys } from "./project/environment-by-key.ts";
import { environmentByKeyIn } from "./project/environment-by-key.ts";

const withoutAudit = Environments.layer.pipe(
  Layer.merge(Projects.layer),
  Layer.fresh
);

/**
 * Evaluates flags with the rules in the database of your app. On the first start, it creates the project and the environment.
 *
 * @param options - The keys of the project and the environment, and how long the app waits for its first flags.
 * @returns A layer that provides `Flags`.
 */
export const layer = (options: EnvironmentKeys & WaitOptions) =>
  Layer.effect(
    Flags,
    Effect.gen(function* () {
      const environmentByKey = environmentByKeyIn({
        environments: yield* Environments,
        projects: yield* Projects,
      });

      const { environmentId } = yield* environmentByKey(options);
      const rulesets = yield* Rulesets;

      return yield* flagsFrom(
        rulesets.changes(environmentId).pipe(
          Stream.tapError(() =>
            Effect.logWarning(
              "The environment does not exist. The flags keep their values. To create the environment again, restart the app"
            )
          ),
          Stream.retry(Schedule.spaced("5 seconds")),
          Stream.orDie
        ),
        options
      );
    })
  ).pipe(Layer.provide([withoutAudit, Rulesets.layer]));

/**
 * The routes that browsers and other services load flags from. Add them to the `HttpRouter` of your app.
 *
 * The connections stay open, so a Node server waits up to 20 seconds for them when it stops. To change this time, set `gracefulShutdownTimeout` in `NodeHttpServer.layer`. The SDKs reconnect automatically.
 *
 * @stability unstable
 */
export { sdkApiLayer as routes } from "@louver/api/sdk/routes";
