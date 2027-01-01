import * as Cloudflare from "@alchemy.run/cloudflare";
import { MaxTokenDaysSchema } from "@louver/contracts/user/token-expiry";
import { EmailSchema } from "@louver/contracts/user/user";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

/** Louver on Cloudflare. `DOMAIN` is a domain of the account, for example `flags.example.com`. Without it, Louver gets an address on `workers.dev`. `MAIL_FROM` is the address that Louver sends mails from. Without it, Louver sends none. `MAX_TOKEN_DAYS` limits the lifetime of access tokens. */
export const installation = Effect.gen(function* () {
  const domain = yield* Config.option(Config.String("DOMAIN"));

  const sender = yield* Config.option(Config.schema(EmailSchema, "MAIL_FROM"));

  const maxTokenDays = yield* Config.option(
    Config.schema(MaxTokenDaysSchema, "MAX_TOKEN_DAYS")
  );

  const { url } = yield* Cloudflare.Worker("Louver", {
    bundle: false,
    compatibility: {
      date: "2026-11-17",
      flags: ["global_fetch_strictly_public"],
    },
    domain: Option.getOrNull(domain),
    observability: {
      enabled: true,
      logs: { enabled: true, invocationLogs: false },
      redactQueryString: true,
      traces: { enabled: false },
    },
    main: `${import.meta.dirname}/../apps/worker/dist/index.js`,
    workersDev: Option.isNone(domain),
    env: {
      ...Option.match(sender, {
        onNone: () => ({}),
        onSome: (from) => ({
          EMAIL: Cloudflare.Email.SendEmail("Email"),
          MAIL_FROM: from,
        }),
      }),
      ...Option.match(maxTokenDays, {
        onNone: () => ({}),
        onSome: (days) => ({ MAX_TOKEN_DAYS: `${days}` }),
      }),
      APP_ENV: "production",
      APP_URL: Cloudflare.Worker.URL,
      AUTH_SECRET: Alchemy.makeRandom("AuthSecret"),
      CLIENT_IP_HEADER: "cf-connecting-ip",
      LOUVER: Cloudflare.DurableObject("Louver"),
    },
  });

  return { url };
});
