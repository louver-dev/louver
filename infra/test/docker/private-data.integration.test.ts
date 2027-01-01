import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer as withLayer } from "@effect/vitest";
import { openBrowser, signIn } from "@louver/worker/test-app";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { lineWith, linesOf } from "#test/setup/log-lines.ts";
import {
  configWithUser,
  mailSettings,
  marker,
  useEverything,
} from "#test/setup/private-data.ts";
import {
  PublicServer,
  address,
  composeWith,
} from "#test/setup/public-server.ts";
import { outputOf } from "#test/setup/repository.ts";
import { addFlag } from "#test/setup/watched-flag.ts";

const decodeAnswered = Schema.decodeOption(
  Schema.fromJsonString(
    Schema.Struct({ path: Schema.String, status: Schema.Int })
  )
);

const answersIn = (lines: readonly string[]) =>
  Arr.map(
    Arr.getSomes(Arr.map(lines, (line) => decodeAnswered(line))),
    ({ path, status }) => `${status} ${path}`
  );

withLayer(
  Layer.merge(
    NodeServices.layer,
    PublicServer.layer(composeWith(mailSettings))
  ),
  {
    excludeTestServices: true,
    timeout: "10 minutes",
  }
)((it) => {
  it.effect(
    "a failed save can be found with the ID in its answer",
    () =>
      Effect.gen(function* () {
        const requestId = yield* Ref.make("");

        const client = yield* HttpClient.HttpClient.pipe(
          Effect.map(
            HttpClient.tap(({ headers }) =>
              Ref.set(requestId, headers["x-request-id"] ?? "")
            )
          )
        );

        const browser = yield* openBrowser(`${address}/`, address).pipe(
          Effect.provideService(HttpClient.HttpClient, client)
        );

        yield* signIn(browser);

        const flag = yield* addFlag("shop");

        yield* browser
          .rpc("flags.saveConfig", {
            ...flag,
            config: configWithUser,
            expectedRevision: 7,
          })
          .pipe(Effect.flip);

        const failedId = yield* Ref.get(requestId);
        const line = yield* lineWith("louver", failedId);

        assert.include(line, '"failure":"RevisionConflict"');
      }),
    60_000
  );

  it.effect(
    "no log has data of a user, a secret, or a typed text",
    () =>
      Effect.gen(function* () {
        const { site } = yield* PublicServer;
        const flag = yield* addFlag("kiosk");

        const secrets = yield* useEverything(flag);

        yield* outputOf("docker", [
          "stop",
          "--timeout=-1",
          site.louver.getId(),
        ]);

        yield* HttpClient.get(`${address}/projects/kiosk?query=${marker}`);

        yield* lineWith("reachable", '"status":502');

        const louver = yield* linesOf("louver");
        const caddy = yield* linesOf("reachable");

        const leaks = Arr.filter([...louver, ...caddy], (line) =>
          Arr.some(secrets, (secret) => Str.includes(secret)(line))
        );

        assert.deepStrictEqual(leaks, []);

        assert.include(
          Arr.join(louver, "\n"),
          "The assistant called explain_flag: success"
        );

        assert.includeMembers(answersIn(louver), [
          "200 /louver/auth/oauth2/consent",
          "200 /louver/auth/oauth2/token",
          "200 /louver/auth/request-password-link",
          "200 /louver/auth/reset-password",
          "200 /louver/auth/sign-in/email",
          "200 /louver/rpc",
          "200 /louver/sdk/v1/flags",
          "200 /louver/sdk/v1/rulesets",
          "302 /louver/auth/oauth2/authorize",
          "400 /louver/auth/oauth2/token",
          "400 /louver/auth/reset-password",
          "400 /louver/rpc",
          "401 /louver/auth/sign-in/email",
          "401 /louver/mcp",
          "401 /louver/sdk/v1/flags",
          "401 /louver/sdk/v1/rulesets",
        ]);
      }),
    60_000
  );
});
