import * as SqliteClient from "@effect/sql-sqlite-do/SqliteClient";
import { Alarm } from "@louver/auth/alarm";
import { auditWithNames } from "@louver/auth/audit";
import { Auth } from "@louver/auth/auth";
import { AuthSecret } from "@louver/auth/auth-secret";
import { DailyCleanUp } from "@louver/auth/daily-clean-up";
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

const CleanUp = Alarm.pipe(
  Effect.map(({ wakeAt }) =>
    DailyCleanUp.layer({ wakeAt: wakeAt("clean-up") })
  ),
  Layer.unwrap
);

const TokenLifetime = Env.pipe(
  Effect.map(({ MAX_TOKEN_DAYS }) => Option.map(MAX_TOKEN_DAYS, Duration.days)),
  Layer.effect(MaxTokenLifetime)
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
    Layer.provideMerge(Layer.mergeAll(CleanUp, mailsLayer(bindings))),
    Layer.provideMerge(
      Alarm.layer((time) => Effect.promise(() => storage.setAlarm(time)))
    ),
    Layer.provideMerge(Layer.mergeAll(Secret, TokenLifetime, auditWithNames)),
    Layer.provideMerge(databaseLayer),
    Layer.provide(SqliteClient.layer({ storage })),
    Layer.provideMerge(Layer.mergeAll(BodyLimit, SharedTurns)),
    Layer.provideMerge(Env.layer(bindings))
  );
