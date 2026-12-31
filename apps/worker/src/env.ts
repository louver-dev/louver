import { ServerAddressSchema } from "@louver/contracts/server-address";
import { AuthSecretSchema } from "@louver/contracts/user/credentials";
import { MaxTokenDaysSchema } from "@louver/contracts/user/token-expiry";
import { EmailSchema } from "@louver/contracts/user/user";
import { SmtpUrlSchema } from "@louver/mail/smtp-url";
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

const checked = Config.schema(
  Schema.Struct({
    APP_URL: ServerAddressSchema,
    AUTH_SECRET: AuthSecretSchema,
    MAIL_FROM: Schema.optionalKey(EmailSchema),
    MAX_TOKEN_DAYS: Schema.optionalKey(MaxTokenDaysSchema),
    SMTP_URL: Schema.optionalKey(SmtpUrlSchema),
  })
);

const settings = checked.pipe(
  Config.flatMap(({ MAIL_FROM, MAX_TOKEN_DAYS, SMTP_URL }) =>
    Config.map(
      config,
      Struct.assign({
        MAIL_FROM: Option.fromUndefinedOr(MAIL_FROM),
        MAX_TOKEN_DAYS: Option.fromUndefinedOr(MAX_TOKEN_DAYS),
        SMTP_URL: Option.fromUndefinedOr(SMTP_URL),
      })
    )
  )
);

/** What the platform passes to the Worker. The value of a setting that is not set is `null`. */
export type Bindings = Readonly<Record<string, unknown>> & {
  /** Sends mails on Cloudflare. */
  readonly EMAIL?: SendEmail;
  /** The network of the mail server. */
  readonly MAIL_NETWORK?: Fetcher;
};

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
