import * as SqliteClient from "@effect/sql-sqlite-do/SqliteClient";
import { auditWithNames } from "@louver/auth/audit";
import { Auth } from "@louver/auth/auth";
import { AuthSecret } from "@louver/auth/auth-secret";
import { MaxTokenLifetime } from "@louver/auth/max-token-lifetime";
import { Setup } from "@louver/auth/setup";
import { Users } from "@louver/auth/users";
import { layer as databaseLayer } from "@louver/db/durable-object";
import { Members } from "@louver/server/members";
import * as ByteSize from "effect/ByteSize";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { initLoggerLayer, loggerLayer } from "evlog/effect";

import { Env } from "./env.ts";
import type { Bindings } from "./env.ts";
import { mailsLayer } from "./mails.ts";
import { SharedTurns } from "./shared-turns.ts";

const AuthLayer = Env.pipe(
  Effect.map(({ APP_URL, CLIENT_IP_HEADER }) =>
    Auth.layer({
      baseUrl: APP_URL,
      ...Option.match(CLIENT_IP_HEADER, {
        onNone: () => ({}),
        onSome: (clientIpHeader) => ({ clientIpHeader }),
      }),
    })
  ),
  Layer.unwrap
);

const Secret = Env.pipe(
  Effect.map(({ AUTH_SECRET }) => AuthSecret.layer(AUTH_SECRET)),
  Layer.unwrap
);

const TokenLifetime = Env.pipe(
  Effect.map(({ MAX_TOKEN_DAYS }) => Option.map(MAX_TOKEN_DAYS, Duration.days)),
  Layer.effect(MaxTokenLifetime)
);

const Logging = Env.pipe(
  Effect.map(({ APP_ENV }) =>
    Layer.merge(
      initLoggerLayer({
        env: { environment: APP_ENV, service: "louver" },
        pretty: APP_ENV === "development",
      }),
      loggerLayer()
    )
  ),
  Layer.unwrap
);

const BodyLimit = Layer.succeed(
  HttpIncomingMessage.MaxBodySize,
  ByteSize.mebibytes(1)
);

/** Everything that the routes and the alarm of an installation need. It stores its data in one Durable Object. */
export const servicesLayer = (
  storage: DurableObjectStorage,
  bindings: Bindings
) =>
  Layer.mergeAll(AuthLayer, Members.layer, Setup.layer, Users.layer).pipe(
    Layer.provideMerge(mailsLayer(storage, bindings)),
    Layer.provideMerge(Layer.mergeAll(Secret, TokenLifetime, auditWithNames)),
    Layer.provideMerge(databaseLayer),
    Layer.provide(SqliteClient.layer({ storage })),
    Layer.provideMerge(Layer.mergeAll(BodyLimit, Logging, SharedTurns)),
    Layer.provideMerge(Env.layer(bindings))
  );
