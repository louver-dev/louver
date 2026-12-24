import { AuthSecretSchema } from "@louver/contracts/user/credentials";
import { MaxTokenDaysSchema } from "@louver/contracts/user/token-expiry";
import * as Config from "effect/Config";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Context from "effect/Context";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { config } from "./env.gen.ts";

const localOrigin =
  /^http:\/\/(?:(?:[^/]+\.)?localhost|127(?:\.\d+){3}|\[::1\])(?::\d+)?$/u;

const AppUrl = Schema.URLFromString.check(
  Schema.makeFilter(
    ({ origin, protocol }) => protocol === "https:" || localOrigin.test(origin),
    {
      expected:
        "an address that starts with https://, or with http:// on localhost",
    }
  )
);

const checked = Config.schema(
  Schema.Struct({
    APP_URL: AppUrl,
    AUTH_SECRET: AuthSecretSchema,
    MAX_TOKEN_DAYS: Schema.optionalKey(MaxTokenDaysSchema),
  })
);

const settings = checked.pipe(
  Config.flatMap(({ MAX_TOKEN_DAYS }) =>
    Config.map(
      config,
      Struct.assign({ MAX_TOKEN_DAYS: Option.fromUndefinedOr(MAX_TOKEN_DAYS) })
    )
  )
);

/** What the platform passes to the Worker. The value of a setting that is not set is `null`. */
export type Bindings = Readonly<
  Record<string, DurableObjectNamespace | string | null>
>;

/** The settings of the app. `.env.schema` describes them. */
export class Env extends Context.Service<
  Env,
  Config.Success<typeof settings>
>()("@louver/worker/env") {
  /** Reads the settings from the bindings of the Worker. */
  static readonly layer = (bindings: Bindings) =>
    Layer.effect(
      this,
      settings.parse(
        ConfigProvider.fromEnv({
          env: Record.filter(bindings, Predicate.isString),
        })
      )
    );
}
