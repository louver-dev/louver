import type { ProjectSchema } from "@louver/contracts/project/project";
import { SetupCodeSchema, WrongSetupCode } from "@louver/contracts/user/setup";
import { UserSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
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

import { flagCalls, startFlags } from "./flag-configs.ts";
import type { FlagsStart } from "./flag-configs.ts";
import { jonas, kiosk, lena } from "./kiosk.ts";
import { accessCalls, startAccess } from "./louver/access.ts";
import { logCalls, logHandlers, logOf } from "./louver/audit-log.ts";
import type { Entry } from "./louver/audit-log.ts";
import { consentRoutes, empty, signedQuery } from "./louver/consent.ts";
import { linkToken, peopleCalls, startPeople } from "./louver/people.ts";
import type { PeopleStart } from "./louver/people.ts";
import { projectCalls, startProjects } from "./louver/projects.ts";
import { settingsCalls, startSettings } from "./louver/settings.ts";
import type { SettingsStart } from "./louver/settings.ts";

export const passphrase = "correct horse battery";
export const sessionCookie = "session=lena";

export const setupCode = "the code from the log";

const calls = RpcGroup.make(
  Rpc.make("setup.isDone", { success: Schema.Boolean }),
  Rpc.make("setup.run", {
    error: WrongSetupCode,
    payload: { code: SetupCodeSchema },
    success: UserSchema,
  })
);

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

export interface Start extends FlagsStart, PeopleStart, SettingsStart {
  readonly access?: Parameters<typeof startAccess>[0];
  /** The address of the assistant that sent the user to the sign-in. */
  readonly assistant?: string;
  readonly isSetUp?: boolean;
  readonly isSignedIn?: boolean;
  /** The entries of the audit log. A test can add some while the page is open. */
  readonly log?: Ref.Ref<readonly Entry[]>;
  readonly projects?: readonly (typeof ProjectSchema.Type)[];
}

const body = HttpServerRequest.HttpServerRequest.pipe(
  Effect.flatMap(({ json }) => json)
);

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
    const settings = yield* startSettings(start);
    const wrongAttempts = yield* Ref.make(0);

    const people = yield* startPeople(start, (cookies = "") =>
      Str.includes(sessionCookie)(cookies)
        ? Effect.succeed(true)
        : Ref.get(isSignedIn)
    );

    const projects = yield* startProjects(start.projects ?? [kiosk], {
      ...settings,
      signedIn: people.signedIn,
    });

    const handlers = calls.toLayer({
      "setup.isDone": () => Ref.get(isSetUp),
      "setup.run": Effect.fnUntraced(function* ({ code }) {
        if (Redacted.value(code) !== setupCode) {
          return yield* new WrongSetupCode();
        }

        yield* Ref.set(isSetUp, true);

        return start.user ?? lena;
      }),
    });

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

    const signIn = Effect.gen(function* () {
      const credentials = yield* body;

      if (!isRightSignIn(credentials)) {
        return yield* refuse;
      }

      if (credentials.email === jonas.email) {
        yield* people.signInAs(jonas);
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
          : Effect.succeed(empty("BadRequest"))
      ),
      Effect.orDie
    );

    const changePassword = Effect.gen(function* () {
      if (!isRightPassword(yield* body)) {
        return empty("BadRequest");
      }

      yield* access.endAll;

      return yield* HttpServerResponse.json({});
    }).pipe(Effect.orDie);

    return Layer.mergeAll(
      RpcServer.layerHttp({
        group: calls.merge(
          accessCalls,
          flagCalls,
          logCalls,
          peopleCalls,
          projectCalls,
          settingsCalls
        ),
        path: "/louver/rpc",
        protocol: "http",
      }).pipe(
        Layer.provide([
          handlers,
          access.handlers,
          flags.handlers,
          logHandlers(start.log ?? logOf([])),
          people.handlers,
          projects,
          settings.handlers,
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
