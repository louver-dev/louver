import { Environments } from "@louver/server/environments";
import { Projects } from "@louver/server/projects";
import { Rulesets } from "@louver/server/rulesets";
import { Effect, Layer, Stream } from "effect";

import { environmentByKey } from "#louver/environment-by-key.ts";
import { Flags } from "#louver/flags.ts";
import type { WaitOptions } from "#louver/reader.ts";
import { makeReader } from "#louver/reader.ts";

/** Evaluates flags on the database of the app, without a network. The first start creates the project and the environment. */
export const layer = (
  options: WaitOptions & {
    readonly environment: string;
    readonly project: string;
  }
) =>
  Layer.effect(
    Flags,
    Effect.gen(function* () {
      const { id } = yield* environmentByKey(options);
      const rulesets = yield* Rulesets;

      return yield* makeReader(
        rulesets
          .changes(id)
          .pipe(Stream.catchTag("EnvironmentNotFound", () => Stream.empty)),
        options
      );
    })
  ).pipe(Layer.provide([Environments.layer, Projects.layer, Rulesets.layer]));

/**
 * The routes that browsers and other services read flags from. Add them to the `HttpRouter` of the app.
 *
 * @stability unstable
 */
export { sdkApiLayer as routes } from "@louver/server/sdk-api";
