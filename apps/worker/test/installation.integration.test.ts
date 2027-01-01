import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { SdkApi, SdkKeyAuth } from "@louver/api/sdk";
import { EntityKeySchema } from "@louver/contracts/key";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import { Database } from "@louver/db/database";
import { layerFromFile } from "@louver/db/test-node";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

import {
  openBrowser,
  owner,
  setUpOwner,
  settings,
  startApp,
} from "#test/setup/app.ts";

const LogEntry = Schema.fromJsonString(
  Schema.Struct({
    path: Schema.String,
    rpcs: Schema.Struct({ name: Schema.String, outcome: Schema.String }).pipe(
      Schema.Array,
      Schema.optionalKey
    ),
    status: Schema.Finite,
  })
);

const StartEntry = Schema.fromJsonString(
  Schema.Struct({
    error: Schema.Struct({ message: Schema.String }),
    level: Schema.String,
    message: Schema.String,
  })
);

const named = (key: string) => ({
  key: EntityKeySchema.make(key),
  name: NameSchema.make(`The ${key}`),
});

const config = {
  fallthrough: { type: "variant" as const, variant: "on" },
  offVariant: "off",
  on: true,
  rules: [],
  targets: [],
};

const auditEvents = Effect.fnUntraced(function* (folder: string) {
  const files = yield* FileSystem.FileSystem;
  const objects = `${folder}/do/-Louver`;
  const names = yield* files.readDirectory(objects);

  const filename = yield* Arr.findFirst(
    names,
    (name) => Str.endsWith(name, ".sqlite") && name !== "metadata.sqlite"
  ).pipe(Effect.fromOption);

  const read = Effect.flatMap(Database, (db) =>
    db
      .select({ event: db.tables.auditEvents.event })
      .from(db.tables.auditEvents)
  );

  const events = yield* Effect.provide(
    read,
    layerFromFile(`${objects}/${filename}`)
  );

  return Arr.map(events, ({ event }) => event["_tag"]);
});

it.layer(Layer.merge(NodeHttpClient.layerUndici, NodeServices.layer))(
  (test) => {
    test.effect("logs the calls of a request without their content", () =>
      Effect.gen(function* () {
        const app = yield* startApp();
        const { client, rpc } = yield* setUpOwner(app);

        yield* client.get("/health");

        yield* rpc("projects.create", named("shop"));

        const lines = yield* Queue.takeN(app.logs, 3);

        const entries = yield* Schema.decodeEffect(Schema.Array(LogEntry))(
          lines
        );

        assert.deepStrictEqual(entries, [
          {
            path: "/louver/rpc",
            rpcs: [{ name: "setup.run", outcome: "success" }],
            status: HttpStatus.fromLiteral("Ok"),
          },
          {
            path: "/louver/auth/sign-in/email",
            status: HttpStatus.fromLiteral("Ok"),
          },
          {
            path: "/louver/rpc",
            rpcs: [{ name: "projects.create", outcome: "success" }],
            status: HttpStatus.fromLiteral("Ok"),
          },
        ]);

        for (const content of [owner.email, owner.name, "shop"]) {
          assert.notInclude(Arr.join(lines, "\n"), content);
        }
      })
    );

    test.effect("logs the setup code on its own line after a wrong code", () =>
      Effect.gen(function* () {
        const { href, logs, setupCodes } = yield* startApp();
        const { rpc } = yield* openBrowser(href);

        const { _tag } = yield* Effect.flip(
          rpc("setup.run", {
            ...owner,
            code: Redacted.make("wrong"),
            password: Redacted.make("correct horse battery"),
          })
        );

        const [atStart, again] = yield* Queue.takeN(setupCodes, 2);
        const entry = yield* Queue.take(logs);

        assert.strictEqual(_tag, "WrongSetupCode");

        assert.deepStrictEqual(again, atStart);

        assert.include(entry, "WrongSetupCode");
      })
    );

    test.effect("sends a changed flag to an app that is connected", () =>
      Effect.gen(function* () {
        const installation = yield* startApp();
        const { rpc } = yield* setUpOwner(installation);
        const { id: projectId } = yield* rpc("projects.create", named("shop"));

        const { id: environmentId } = yield* rpc("environments.create", {
          ...named("production"),
          projectId,
        });

        const { id: flagId } = yield* rpc("flags.create", {
          ...named("checkout"),
          clientSide: false,
          defaultVariants: { off: "off", on: "on" },
          description: DescriptionSchema.make(""),
          maintainerId: null,
          projectId,
          tags: [],
          variants: [
            { id: "on", value: true },
            { id: "off", value: false },
          ],
        });

        const { secret } = yield* rpc("sdkKeys.create", {
          environmentId,
          projectId,
          kind: "server",
          name: NameSchema.make("The shop"),
        });

        const app = yield* HttpApiClient.make(SdkApi, {
          baseUrl: installation.href,
        }).pipe(
          Effect.provide([
            FetchHttpClient.layer,
            HttpApiMiddleware.layerClientSecurity(
              SdkKeyAuth,
              "bearer",
              Effect.succeed(secret)
            ),
          ])
        );

        const published = yield* app.rulesets();

        const rulesets = yield* Stream.toQueue(published, {
          capacity: "unbounded",
        });

        const before = yield* Queue.take(rulesets);

        yield* rpc("flags.saveConfig", {
          config,
          environmentId,
          flagId,
          projectId,
          expectedRevision: 0,
        });

        const after = yield* Queue.take(rulesets);

        assert.isFalse(before.flags["checkout"]?.on);

        assert.isTrue(after.flags["checkout"]?.on);
      })
    );

    test.effect("keeps its data after a restart", () =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;

        const storage = {
          resourcePersistencePath: yield* files.makeTempDirectoryScoped(),
        };

        yield* startApp(settings, storage).pipe(
          Effect.flatMap(setUpOwner),
          Effect.scoped
        );

        const { href } = yield* startApp(settings, storage);
        const { rpc } = yield* openBrowser(href);

        const isDone = yield* rpc("setup.isDone", undefined);
        const recorded = yield* auditEvents(storage.resourcePersistencePath);

        assert.isTrue(isDone);

        assert.deepStrictEqual(recorded, ["user.created", "user.signedIn"]);
      })
    );

    test.effect("adds a warning to the log entry of its request", () =>
      Effect.gen(function* () {
        const { APP_ENV, APP_URL, AUTH_SECRET } = settings;

        const { href, logs } = yield* startApp({
          APP_ENV,
          APP_URL,
          AUTH_SECRET,
        });

        const { post } = yield* openBrowser(href);

        yield* post("/louver/auth/sign-in/email", {});

        const line = yield* Queue.take(logs);

        const entry = yield* Schema.decodeEffect(
          Schema.fromJsonString(
            Schema.Struct({
              level: Schema.String,
              requestLogs: Schema.Tuple([
                Schema.Struct({ message: Schema.String }),
              ]),
            })
          )
        )(line);

        assert.strictEqual(entry.level, "warn");

        assert.include(entry.requestLogs[0].message, "no client address");
      })
    );

    test.effect.each([
      { setting: "APP_ENV", value: "" },
      { setting: "APP_URL", value: "localhost:8080" },
      { setting: "APP_URL", value: "http://flags.example.com" },
      { setting: "AUTH_SECRET", value: "too short" },
      { setting: "MAX_TOKEN_DAYS", value: "0" },
      { setting: "MAX_TOKEN_DAYS", value: "30.5" },
      { setting: "MAX_TOKEN_DAYS", value: "1 year" },
    ])(
      "names the setting $setting if it is '$value', and serves no request",
      ({ setting, value }) =>
        Effect.gen(function* () {
          const { href, logs } = yield* startApp({
            ...settings,
            [setting]: value,
          });

          const { client } = yield* openBrowser(href);
          const { status } = yield* client.get("/health");
          const line = yield* Queue.take(logs);

          const { error, ...entry } =
            yield* Schema.decodeEffect(StartEntry)(line);

          assert.strictEqual(
            status,
            HttpStatus.fromLiteral("InternalServerError")
          );

          assert.deepStrictEqual(entry, {
            level: "fatal",
            message: "Louver cannot start",
          });

          assert.include(error.message, setting);
        })
    );
  }
);
