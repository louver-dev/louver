import { KeyTaken } from "@louver/contracts/key";
import type { ProjectSchema } from "@louver/contracts/project/project";
import { SetupCodeSchema, WrongSetupCode } from "@louver/contracts/user/setup";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import { UserSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as RpcServer from "effect/rpc/RpcServer";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import { flagCalls, startFlags } from "./flag-configs.ts";
import type { FlagsStart } from "./flag-configs.ts";
import { jonas, kiosk, lena, projectCalls } from "./kiosk.ts";
import { accessCalls, startAccess } from "./louver/access.ts";
import { consentRoutes, signedQuery } from "./louver/consent.ts";

export const passphrase = "correct horse battery";
export const sessionCookie = "session=lena";

export const setupCode = "the code from the log";
export const linkToken = "token-of-the-link";

const calls = RpcGroup.make(
  Rpc.make("setup.isDone", { success: Schema.Boolean }),
  Rpc.make("setup.run", {
    error: WrongSetupCode,
    payload: { code: SetupCodeSchema },
    success: UserSchema,
  }),
  Rpc.make("users.current", { error: Unauthorized, success: UserSchema }),
  Rpc.make("users.rename", {
    error: Unauthorized,
    payload: Struct.pick(UserSchema.fields, ["name"]),
    success: UserSchema,
  })
).merge(projectCalls);

const isRightSignIn = Schema.is(
  Schema.Struct({
    email: Schema.Literals([jonas.email, lena.email]),
    password: Schema.Literal(passphrase),
  })
);

const hasSignedQuery = Schema.is(
  Schema.Struct({ oauth_query: Schema.Literal(signedQuery) })
);

const isRightPassword = Schema.is(
  Schema.Struct({ currentPassword: Schema.Literal(passphrase) })
);

const isRightLink = Schema.is(
  Schema.Struct({ token: Schema.Literal(linkToken) })
);

export const assistant = "https://assistant.example/callback";
const attemptLimit = 2;
const waitSeconds = 2;

export interface Start extends FlagsStart {
  readonly access?: Parameters<typeof startAccess>[0];
  /** The address of the assistant that sent the user to the sign-in. */
  readonly assistant?: string;
  readonly isSetUp?: boolean;
  readonly isSignedIn?: boolean;
  readonly projects?: readonly (typeof ProjectSchema.Type)[];
  readonly user?: typeof UserSchema.Type;
}

const body = HttpServerRequest.HttpServerRequest.pipe(
  Effect.flatMap(({ json }) => json)
);

const status = (name: "BadRequest" | "TooManyRequests" | "Unauthorized") =>
  HttpServerResponse.empty({ status: HttpStatus.fromLiteral(name) });

/**
 * The routes of a server that knows Lena and Jonas. Lena is who sends `sessionCookie`, and everybody
 * until Jonas signs in.
 * After two wrong passwords it asks for a wait.
 */
export const louverRoutes = (start: Start = {}) =>
  Effect.gen(function* () {
    const access = yield* startAccess(start.access ?? {});
    const flags = yield* startFlags(start);
    const isSetUp = yield* Ref.make(start.isSetUp ?? true);
    const isSignedIn = yield* Ref.make(start.isSignedIn ?? false);
    const projects = yield* Ref.make(start.projects ?? [kiosk]);
    const user = yield* Ref.make(start.user ?? lena);
    const wrongAttempts = yield* Ref.make(0);

    const currentUser = Effect.fnUntraced(function* (cookies?: string) {
      const hasCookie = Str.includes(sessionCookie)(cookies ?? "");

      return hasCookie || (yield* Ref.get(isSignedIn))
        ? yield* Ref.get(user)
        : yield* new Unauthorized();
    });

    const handlers = calls.toLayer({
      "projects.create": Effect.fnUntraced(function* (
        { key, name },
        { headers }
      ) {
        yield* currentUser(headers["cookie"]);

        if (key === kiosk.key && name !== kiosk.name) {
          return yield* new KeyTaken();
        }

        yield* Ref.set(projects, [kiosk]);

        return kiosk;
      }),
      "projects.list": (_payload, { headers }) =>
        Effect.andThen(currentUser(headers["cookie"]), Ref.get(projects)),
      "setup.isDone": () => Ref.get(isSetUp),
      "setup.run": Effect.fnUntraced(function* ({ code }) {
        if (Redacted.value(code) !== setupCode) {
          return yield* new WrongSetupCode();
        }

        yield* Ref.set(isSetUp, true);

        return yield* Ref.get(user);
      }),
      "users.current": (_payload, { headers }) =>
        currentUser(headers["cookie"]),
      "users.rename": ({ name }, { headers }) =>
        Effect.andThen(
          currentUser(headers["cookie"]),
          Ref.updateAndGet(user, Struct.assign({ name }))
        ),
    });

    const refuse = Effect.gen(function* () {
      const attempts = yield* Ref.updateAndGet(wrongAttempts, Num.increment);

      return attempts > attemptLimit
        ? HttpServerResponse.setHeader(
            status("TooManyRequests"),
            "x-retry-after",
            `${waitSeconds}`
          )
        : status("Unauthorized");
    });

    const signIn = Effect.gen(function* () {
      const credentials = yield* body;

      if (!isRightSignIn(credentials)) {
        return yield* refuse;
      }

      if (credentials.email === jonas.email) {
        yield* Ref.set(user, jonas);
      }

      yield* Ref.set(isSignedIn, true);

      return yield* HttpServerResponse.json(
        hasSignedQuery(credentials) ? { url: start.assistant ?? assistant } : {}
      );
    }).pipe(Effect.orDie);

    const signOut = Ref.set(isSignedIn, false).pipe(
      Effect.andThen(HttpServerResponse.json({})),
      Effect.orDie
    );

    const setPassword = body.pipe(
      Effect.flatMap((link) =>
        isRightLink(link)
          ? HttpServerResponse.json({})
          : Effect.succeed(status("BadRequest"))
      ),
      Effect.orDie
    );

    const changePassword = Effect.gen(function* () {
      if (!isRightPassword(yield* body)) {
        return status("BadRequest");
      }

      yield* access.endAll;

      return yield* HttpServerResponse.json({});
    }).pipe(Effect.orDie);

    return Layer.mergeAll(
      RpcServer.layerHttp({
        group: calls.merge(accessCalls, flagCalls),
        path: "/louver/rpc",
        protocol: "http",
      }).pipe(
        Layer.provide([
          handlers,
          access.handlers,
          flags.handlers,
          RpcSerialization.layerNdjson,
        ])
      ),
      isSignedIn.pipe(Ref.get, consentRoutes),
      HttpRouter.add("POST", "/louver/auth/change-password", changePassword),
      flags.live,
      HttpRouter.add("POST", "/louver/auth/reset-password", setPassword),
      HttpRouter.add("POST", "/louver/auth/sign-in/email", signIn),
      HttpRouter.add("POST", "/louver/auth/sign-out", signOut)
    );
  }).pipe(Layer.unwrap);
