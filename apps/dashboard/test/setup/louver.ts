import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema, KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
import { ProjectSchema } from "@louver/contracts/project/project";
import { NameSchema } from "@louver/contracts/text";
import { SetupCodeSchema, WrongSetupCode } from "@louver/contracts/user/setup";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import { UserIdSchema, UserSchema } from "@louver/contracts/user/user";
import * as DateTime from "effect/DateTime";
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

export const passphrase = "correct horse battery";
export const sessionCookie = "session=lena";

const createdAt = DateTime.toDateUtc(
  DateTime.makeUnsafe("2026-01-01T00:00:00Z")
);

export const lena = UserSchema.make({
  id: UserIdSchema.make("lena"),
  name: "Lena Hofmann",
  email: "lena@kiosk.example",
  owner: true,
  createdAt,
});

export const kiosk = ProjectSchema.make({
  id: ProjectIdSchema.make("019c0000-0000-7000-8000-000000000001"),
  key: EntityKeySchema.make("kiosk"),
  name: NameSchema.make("Kiosk"),
  createdAt,
});

export const setupCode = "the code from the log";
export const linkToken = "token-of-the-link";

const calls = RpcGroup.make(
  Rpc.make("projects.create", {
    error: Schema.Union([Forbidden, KeyTaken, Unauthorized]),
    payload: Struct.pick(ProjectSchema.fields, ["key", "name"]),
    success: ProjectSchema,
  }),
  Rpc.make("projects.list", {
    error: Unauthorized,
    success: Schema.Array(ProjectSchema),
  }),
  Rpc.make("setup.isDone", { success: Schema.Boolean }),
  Rpc.make("setup.run", {
    error: WrongSetupCode,
    payload: { code: SetupCodeSchema },
    success: UserSchema,
  }),
  Rpc.make("users.current", { error: Unauthorized, success: UserSchema })
);

const isLena = Schema.is(
  Schema.Struct({
    email: Schema.Literal(lena.email),
    password: Schema.Literal(passphrase),
  })
);

const isAssistant = Schema.is(Schema.Struct({ oauth_query: Schema.String }));

const isRightLink = Schema.is(
  Schema.Struct({ token: Schema.Literal(linkToken) })
);

export const assistant = "https://assistant.example/callback";
const attemptLimit = 2;
const waitSeconds = 2;

export interface Start {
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
 * The routes of a server that knows Lena. Lena is who sends `sessionCookie`, and everybody after a sign-in.
 * After two wrong passwords it asks for a wait.
 */
export const louverRoutes = (start: Start = {}) =>
  Effect.gen(function* () {
    const { user = lena } = start;
    const isSetUp = yield* Ref.make(start.isSetUp ?? true);
    const isSignedIn = yield* Ref.make(start.isSignedIn ?? false);
    const projects = yield* Ref.make(start.projects ?? [kiosk]);
    const wrongAttempts = yield* Ref.make(0);

    const currentUser = Effect.fnUntraced(function* (cookies?: string) {
      const hasCookie = Str.includes(sessionCookie)(cookies ?? "");

      return hasCookie || (yield* Ref.get(isSignedIn))
        ? user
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

        return user;
      }),
      "users.current": (_payload, { headers }) =>
        currentUser(headers["cookie"]),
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

      if (!isLena(credentials)) {
        return yield* refuse;
      }

      yield* Ref.set(isSignedIn, true);

      return yield* HttpServerResponse.json(
        isAssistant(credentials) ? { url: assistant } : {}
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

    return Layer.mergeAll(
      RpcServer.layerHttp({
        group: calls,
        path: "/louver/rpc",
        protocol: "http",
      }).pipe(Layer.provide([handlers, RpcSerialization.layerNdjson])),
      HttpRouter.add("POST", "/louver/auth/reset-password", setPassword),
      HttpRouter.add("POST", "/louver/auth/sign-in/email", signIn),
      HttpRouter.add("POST", "/louver/auth/sign-out", signOut)
    );
  }).pipe(Layer.unwrap);
