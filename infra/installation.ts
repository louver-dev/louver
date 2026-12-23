import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { Config, Effect, Option } from "effect";

/** Louver on Cloudflare. `DOMAIN` is a domain of the account, for example `flags.example.com`. Without it, Louver gets an address on `workers.dev`. */
export const installation = Effect.gen(function* () {
  const domain = yield* Config.option(Config.String("DOMAIN"));

  const { url } = yield* Cloudflare.Worker("Louver", {
    bundle: false,
    compatibility: { date: "2026-11-17", flags: [] },
    domain: Option.getOrNull(domain),
    main: new URL("../apps/worker/dist/index.js", import.meta.url).pathname,
    workersDev: Option.isNone(domain),
    env: {
      APP_ENV: "production",
      APP_URL: Cloudflare.Worker.URL,
      AUTH_SECRET: Alchemy.makeRandom("AuthSecret"),
      CLIENT_IP_HEADER: "cf-connecting-ip",
      LOUVER: Cloudflare.DurableObject("Louver"),
    },
  });

  return { url };
});
