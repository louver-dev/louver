import { EntityKeySchema } from "@louver/contracts/key";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { EmailSchema } from "@louver/contracts/user/user";
import { owner, password } from "@louver/worker/test-app";
import { callTool, openAssistant } from "@louver/worker/test-assistant";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

import { lineWith } from "./log-lines.ts";
import { startMailServer } from "./mail-server.ts";
import { PublicServer, address, claimedAddress } from "./public-server.ts";
import { Platform, outputOf } from "./repository.ts";
import type { addFlag } from "./watched-flag.ts";

/** It is in every text of a user that `useEverything` sends. */
export const marker = "find-me";
const typed = `${marker}-typed-by-somebody`;
const mailPassword = `${marker}-mail-password`;

const maskOfLogger = "***";
const visitorAddress = "127.0.0.9";

const context = {
  user: { city: `${marker}-city`, key: `${marker}-key` },
};

export const configWithUser = {
  fallthrough: { type: "variant" as const, variant: "on" },
  offVariant: "off",
  on: true,
  rules: [
    {
      conditions: [
        {
          attribute: `${marker}-attribute`,
          kind: "user",
          negate: false,
          test: { operator: "in" as const, values: [context.user.city] },
          type: "attribute" as const,
        },
      ],
      id: "by-city",
      serve: { type: "variant" as const, variant: "off" },
    },
  ],
  targets: [{ keys: [context.user.key], kind: "user", variant: "off" }],
};

const SignedIn = Schema.Struct({
  session: Schema.Struct({ token: Schema.String }),
});

const encodeFlagsRequest = Schema.encodeEffect(
  Schema.fromJsonString(
    Schema.Struct({ context: Schema.Json, sdkKey: Schema.String })
  )
);

const colleague = (name: string) => ({
  email: EmailSchema.make(`${marker}-${name}@example.com`),
  language: "en" as const,
  name: NameSchema.make("Ada"),
  owner: false,
});

const firstEventOf = (request: HttpClientRequest.HttpClientRequest) =>
  HttpClient.execute(request).pipe(
    HttpClientResponse.stream,
    Stream.take(1),
    Stream.runDrain
  );

const useDashboard = Effect.fnUntraced(function* (
  flag: Effect.Success<ReturnType<typeof addFlag>>
) {
  const { owner: browser, signInAt } = yield* PublicServer;
  const { environmentId, projectId } = flag;
  const { client, post, rpc } = browser;

  yield* rpc("flags.saveConfig", {
    ...flag,
    config: configWithUser,
    expectedRevision: 0,
  });

  yield* rpc("flags.saveConfig", {
    ...flag,
    config: { ...configWithUser, offVariant: typed },
    expectedRevision: 1,
  }).pipe(Effect.flip);

  const { id: segmentId } = yield* rpc("segments.create", {
    description: DescriptionSchema.make(typed),
    key: EntityKeySchema.make("testers"),
    name: NameSchema.make(typed),
    projectId,
  });

  yield* rpc("segments.saveConfig", {
    environmentId,
    projectId,
    segmentId,
    config: {
      excluded: [],
      included: [{ keys: [context.user.key], kind: "user" }],
      rules: [],
    },
    expectedRevision: 0,
  });

  yield* rpc("flags.evaluate", { ...flag, context });

  yield* rpc("users.page", { language: "en", query: typed, rows: 10 });

  yield* client.get(`/projects/kiosk/flags?query=${typed}`);

  yield* client.get(`/louver/${typed}`);

  yield* post(`/louver/rpc?search=${typed}`, { typed });

  yield* post("/louver/auth/sign-in/email", {
    email: `${typed}@example.com`,
    password: typed,
  });

  yield* signInAt(visitorAddress, typed);

  const { session } = yield* client
    .get("/louver/auth/get-session")
    .pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(SignedIn)));

  return [session.token];
});

const useSdks = Effect.fnUntraced(function* ({
  environmentId,
  projectId,
}: Effect.Success<ReturnType<typeof addFlag>>) {
  const { owner: browser } = yield* PublicServer;

  const [server, client] = yield* Effect.all(
    [
      browser.rpc("sdkKeys.create", {
        environmentId,
        projectId,
        kind: "server",
        name: NameSchema.make(typed),
      }),
      browser.rpc("sdkKeys.create", {
        environmentId,
        projectId,
        kind: "client",
        name: NameSchema.make(typed),
      }),
    ],
    { concurrency: 1 }
  );

  const secrets = [
    Redacted.value(server.secret),
    Redacted.value(client.secret),
    typed,
  ];

  yield* Effect.forEach(
    secrets,
    Effect.fnUntraced(function* (sdkKey) {
      const body = yield* encodeFlagsRequest({ context, sdkKey });

      yield* HttpClientRequest.post(`${address}/louver/sdk/v1/flags`).pipe(
        HttpClientRequest.bodyText(body),
        firstEventOf
      );

      yield* HttpClientRequest.get(
        `${address}/louver/sdk/v1/rulesets?search=${typed}`
      ).pipe(HttpClientRequest.bearerToken(sdkKey), firstEventOf);
    }),
    { concurrency: 1 }
  );

  return secrets;
});

const useAssistant = Effect.gen(function* () {
  const { owner: browser } = yield* PublicServer;

  const { secret } = yield* browser.rpc("accessTokens.create", {
    expiresAt: Option.none(),
    limits: noLimits,
    name: NameSchema.make(typed),
  });

  const keys = {
    environment: "production",
    flag: "new-checkout",
    project: "kiosk",
  };

  const call = (token: string, input: Readonly<Record<string, Schema.Json>>) =>
    HttpClient.execute(
      callTool(`${address}/`, token, {
        arguments: { ...keys, context, ...input },
        name: "explain_flag",
      })
    );

  const token = Redacted.value(secret);

  yield* call(token, {});

  yield* call(token, { flag: typed });

  yield* call(token, { context: typed });

  yield* call(typed, {});

  const { connect, receiveToken, signIn } = yield* openAssistant(address);
  const { accessToken, code, refreshToken } = yield* connect(browser.client);

  yield* call(accessToken, {});

  yield* HttpClient.get(`${signIn}&state=${typed}`);

  yield* receiveToken(`${address}/?code=${typed}`).pipe(Effect.flip);

  return [accessToken, code, refreshToken, token];
});

const useMails = Effect.gen(function* () {
  const { owner: browser, site } = yield* PublicServer;
  const [network = ""] = site.louver.getNetworkNames();

  const { lastMail } = yield* startMailServer(
    {
      MP_SMTP_ALLOWED_RECIPIENTS: "-invited@",
      MP_SMTP_AUTH: `louver:${mailPassword}`,
      MP_SMTP_AUTH_ALLOW_INSECURE: "true",
    },
    (container) => container.withNetworkMode(network).withNetworkAliases("mail")
  );

  const refused = yield* browser.rpc("users.create", colleague("refused"));

  yield* lineWith("louver", "cannot send");

  const guest = colleague("invited");
  const invited = yield* browser.rpc("users.create", guest);

  const mailedToken = lastMail.pipe(
    Effect.map(({ Text }) => /(?<=set-password#)\S+/u.exec(Text)?.[0] ?? ""),
    Effect.provide(Platform)
  );

  const firstToken = yield* mailedToken;

  yield* Effect.forEach(
    [`${typed}@example.com`, guest.email],
    (email) => browser.post("/louver/auth/request-password-link", { email }),
    { concurrency: 1 }
  );

  const secondToken = yield* mailedToken.pipe(
    Effect.repeat({ until: (token) => token !== firstToken })
  );

  yield* Effect.forEach(
    [typed, secondToken],
    (token) =>
      browser.post("/louver/auth/reset-password", {
        newPassword: typed,
        token,
      }),
    { concurrency: 1 }
  );

  return [
    Redacted.value(refused.link.token),
    Redacted.value(invited.link.token),
    secondToken,
  ];
});

/** The mail settings of Louver, for `useEverything`. */
export const mailSettings = {
  MAIL_FROM: `${marker}@example.com`,
  SMTP_URL: `smtp://louver:${mailPassword}@mail:1025?tls=off`,
};

/**
 * Does what people, apps and an assistant do with Louver, and lets it send mails.
 *
 * @param flag - A flag without a configuration.
 * @returns Everything that no log may have.
 */
export const useEverything = Effect.fnUntraced(function* (
  flag: Effect.Success<ReturnType<typeof addFlag>>
) {
  const { site } = yield* PublicServer;

  const sessionTokens = yield* useDashboard(flag);
  const sdkKeys = yield* useSdks(flag);
  const accessTokens = yield* useAssistant;
  const links = yield* useMails;

  const gateway = yield* outputOf("docker", [
    "inspect",
    "--format={{range .NetworkSettings.Networks}}{{.Gateway}}{{end}}",
    site.reachable.getId(),
  ]);

  return [
    ...accessTokens,
    ...links,
    ...sdkKeys,
    ...sessionTokens,
    Redacted.value(password),
    Str.trim(gateway),
    maskOfLogger,
    claimedAddress,
    marker,
    owner.email,
    visitorAddress,
  ];
});
