import type { Config } from "effect";
import { ConfigProvider, Context, Layer, Predicate, Record } from "effect";

import type { Bindings } from "#worker/cloudflare.ts";
import { config } from "#worker/env.gen.ts";

/** The settings of the app. `.env.schema` describes them. */
export class Env extends Context.Service<Env, Config.Success<typeof config>>()(
  "@louver/worker/env"
) {
  /** Reads the settings from the bindings of the Worker. */
  static readonly layer = (bindings: Bindings) =>
    Layer.effect(
      this,
      config.parse(
        ConfigProvider.fromEnv({
          env: Record.filter(bindings, Predicate.isString),
        })
      )
    );
}
