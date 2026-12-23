import { Environments } from "@louver/server/environments";
import { Projects } from "@louver/server/projects";
import { Rulesets } from "@louver/server/rulesets";
import { Effect, Layer, Schedule, Stream } from "effect";

import type { EnvironmentKeys } from "#louver/environment-by-key.ts";
import { makeEnvironmentByKey } from "#louver/environment-by-key.ts";
import { Flags } from "#louver/flags.ts";
import type { WaitOptions } from "#louver/reader.ts";
import { makeReader } from "#louver/reader.ts";

const withoutAudit = Layer.fresh(
  Layer.merge(Environments.layer, Projects.layer)
);

/** Evaluates flags on the database of the app, without a network. The first start creates the project and the environment. */
export const layer = (options: EnvironmentKeys & WaitOptions) =>
  Layer.effect(
    Flags,
    Effect.gen(function* () {
      const environmentByKey = yield* makeEnvironmentByKey;
      const { environmentId } = yield* environmentByKey(options);
      const rulesets = yield* Rulesets;

      return yield* makeReader(
        rulesets.changes(environmentId).pipe(
          Stream.tapError(() =>
            Effect.logWarning(
              "The environment is missing. Flags keep the values they have. If you create it again, restart the app"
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
 * The routes that browsers and other services read flags from. Add them to the `HttpRouter` of the app.
 *
 * Their streams stay open, so a Node server waits for them when it stops, by default for 20 seconds. Shorten that with `gracefulShutdownTimeout` of `NodeHttpServer.layer`. The SDKs connect again on their own.
 *
 * @stability unstable
 */
export { sdkApiLayer as routes } from "@louver/server/sdk-api";
