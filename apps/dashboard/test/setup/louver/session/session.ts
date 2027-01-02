import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";

import { jonas, lena } from "#test/setup/kiosk.ts";
import { empty, signedQuery } from "#test/setup/louver/consent.ts";
import { linkToken } from "#test/setup/louver/people/people.ts";
import type { startPeople } from "#test/setup/louver/people/people.ts";

import { twoFactorAnswers } from "./two-factor.ts";

export const passphrase = "correct horse battery";

/** Where a sign-in leads for an assistant that sent the user. */
export const assistant = "https://assistant.example/callback";

const attemptLimit = 2;
const waitSeconds = 2;

const RequestSchema = Schema.Struct({
  code: Schema.optional(Schema.String),
  currentPassword: Schema.optional(Schema.String),
  email: Schema.optional(Schema.String),
  newPassword: Schema.optional(Schema.String),
  oauth_query: Schema.optional(Schema.String),
  password: Schema.optional(Schema.String),
  revokeOtherSessions: Schema.optional(Schema.Boolean),
  token: Schema.optional(Schema.String),
});

type Request = typeof RequestSchema.Type;

const route = <E, R>(
  path: `/${string}`,
  answer: (
    request: Request
  ) => Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>
) =>
  HttpRouter.add(
    "POST",
    `/louver/auth${path}`,
    HttpServerRequest.schemaBodyJson(RequestSchema).pipe(
      Effect.flatMap(answer),
      Effect.orDie
    )
  );

const withPassword =
  <E>(answer: Effect.Effect<HttpServerResponse.HttpServerResponse, E>) =>
  ({ password }: Request) =>
    password === passphrase ? answer : twoFactorAnswers.wrongPassword;

/**
 * The routes for a session, a password and two-factor authentication. After two wrong passwords
 * the sign-in asks for a wait.
 */
export const sessionRoutes = Effect.fnUntraced(function* (options: {
  /** The address of the assistant that sent the user to the sign-in. */
  readonly assistant: string | undefined;
  readonly endAccess: Effect.Effect<unknown>;
  readonly endOtherSessions: Effect.Effect<void>;
  readonly isSignedIn: Ref.Ref<boolean>;
  readonly people: Effect.Success<ReturnType<typeof startPeople>>;
}) {
  const { endAccess, endOtherSessions, isSignedIn, people } = options;
  const wrongAttempts = yield* Ref.make(0);
  const done = HttpServerResponse.json({});

  const refuse = Effect.gen(function* () {
    const attempts = yield* Ref.updateAndGet(wrongAttempts, Num.increment);

    return attempts > attemptLimit
      ? HttpServerResponse.setHeader(
          empty("TooManyRequests"),
          "x-retry-after",
          `${waitSeconds}`
        )
      : empty("Unauthorized");
  });

  const letIn = Effect.fnUntraced(function* (request: Request) {
    yield* Ref.set(isSignedIn, true);

    return yield* request.oauth_query === signedQuery
      ? HttpServerResponse.json({ url: options.assistant ?? assistant })
      : done;
  });

  const signIn = Effect.fnUntraced(function* (request: Request) {
    const { email, password } = request;
    const isKnown = email === jonas.email || email === lena.email;

    if (!isKnown || password !== passphrase) {
      return yield* refuse;
    }

    if (email === jonas.email) {
      yield* people.signInAs(jonas);
    }

    return yield* (yield* people.needsCode)
      ? twoFactorAnswers.needsCode
      : letIn(request);
  });

  const withCode = (kind: "app" | "backup") => (request: Request) =>
    twoFactorAnswers.ifCode(kind)(
      request.code,
      Effect.andThen(people.setTwoFactor(true), letIn(request))
    );

  return Layer.mergeAll(
    route(
      "/change-password",
      Effect.fnUntraced(function* (request) {
        const { currentPassword, newPassword = passphrase } = request;

        if (currentPassword !== passphrase || newPassword === passphrase) {
          return empty("BadRequest");
        }

        yield* endAccess;

        if (request.revokeOtherSessions === true) {
          yield* endOtherSessions;
        }

        return yield* done;
      })
    ),
    route("/request-password-link", () =>
      HttpServerResponse.json({ isMailed: people.sendsMails })
    ),
    route("/reset-password", ({ token }) =>
      token === linkToken ? done : Effect.succeed(empty("BadRequest"))
    ),
    route("/sign-in/email", signIn),
    HttpRouter.add(
      "POST",
      "/louver/auth/sign-out",
      isSignedIn.pipe(Ref.set(false), Effect.andThen(done), Effect.orDie)
    ),
    route(
      "/two-factor/disable",
      withPassword(Effect.andThen(people.setTwoFactor(false), done))
    ),
    route("/two-factor/enable", withPassword(twoFactorAnswers.started)),
    route(
      "/two-factor/generate-backup-codes",
      withPassword(twoFactorAnswers.newBackupCodes)
    ),
    route("/two-factor/verify-backup-code", withCode("backup")),
    route("/two-factor/verify-totp", withCode("app"))
  );
});
