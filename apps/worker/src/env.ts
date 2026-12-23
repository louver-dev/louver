import {
  Config,
  ConfigProvider,
  Context,
  Layer,
  Predicate,
  Record,
  Schema,
} from "effect";

import type { Bindings } from "#worker/cloudflare.ts";
import { config } from "#worker/env.gen.ts";

const checked = Config.schema(
  Schema.Struct({
    APP_URL: Schema.URLFromString,
    AUTH_SECRET: Schema.Redacted(Schema.String.check(Schema.isMinLength(32))),
  })
);

/** The settings of the app. `.env.schema` describes them. */
export class Env extends Context.Service<Env, Config.Success<typeof config>>()(
  "@louver/worker/env"
) {
  /** Reads the settings from the bindings of the Worker. */
  static readonly layer = (bindings: Bindings) =>
    Layer.effect(
      this,
      checked.pipe(Config.flatMap(() => config)).parse(
        ConfigProvider.fromEnv({
          env: Record.filter(bindings, Predicate.isString),
        })
      )
    );
}
