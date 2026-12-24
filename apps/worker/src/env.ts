import { AuthSecretSchema } from "@louver/contracts/user/credentials";
import * as Config from "effect/Config";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Context from "effect/Context";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

import type { Bindings } from "./cloudflare.ts";
import { config } from "./env.gen.ts";

const HttpUrl = Schema.URLFromString.check(
  Schema.makeFilter(({ protocol }) => /^https?:$/u.test(protocol), {
    expected: "an address that starts with http:// or https://",
  })
);

const checked = Config.schema(
  Schema.Struct({
    APP_URL: HttpUrl,
    AUTH_SECRET: AuthSecretSchema,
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
