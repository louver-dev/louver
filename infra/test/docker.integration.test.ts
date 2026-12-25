import * as NodeSocketServer from "@effect/platform-node/NodeSocketServer";
import { assert, layer as withLayer } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import { EmailSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import type { StartedTestContainer } from "testcontainers";
import { GenericContainer, RandomPortGenerator, Wait } from "testcontainers";

import { CommandFailed } from "../fail.ts";
import { sdkKey } from "../sdk-key.ts";
import { connectTo } from "../server.ts";
import {
  answer,
  answerSetup,
  connectAssistant,
  owner,
  password,
  setupCodeIn,
} from "./setup/first-user.ts";
import { Platform, outputOf, repository } from "./setup/repository.ts";

const image = "louver:test";
const port = 8080;

const authSecret = Str.repeat("a", 32);
const secret = `AUTH_SECRET=${authSecret}`;

const Image = Layer.effectDiscard(
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

    const exitCode = yield* spawner.exitCode(
      ChildProcess.make(
        "docker",
        [
          "build",
          "--quiet",
          "--file=infra/docker/Dockerfile",
          `--tag=${image}`,
          ".",
        ],
        { cwd: repository, stderr: "inherit" }
      )
    );

    assert.strictEqual(exitCode, 0);
  })
).pipe(Layer.provideMerge(Platform));

const host = "0.0.0.0";
const Address = Schema.Struct({ port: Schema.Finite });
const privateHost = "assistant.example.com";

const start = Effect.fnUntraced(function* (
  environment: Readonly<Record<string, string>> = {}
) {
  const hostPort = yield* Effect.promise(() =>
    new RandomPortGenerator().generatePort()
  );

  const url = `http://localhost:${hostPort}`;

  const container = yield* Effect.acquireRelease(
    Effect.promise(() =>
      new GenericContainer(image)
        .withEnvironment({ APP_URL: url, ...environment })
        .withExtraHosts([{ host: privateHost, ipAddress: "host-gateway" }])
        .withExposedPorts({ container: port, host: hostPort })
        .withWaitStrategy(Wait.forHealthCheck())
        .start()
    ),
    (running) => Effect.promise(() => running.stop())
  );

  return { container, url };
});

const dataOf = (
  container: StartedTestContainer,
  ...conditions: readonly string[]
) =>
  Effect.promise(() =>
    container.exec(["find", "/data", "-mindepth", "1", ...conditions])
  ).pipe(Effect.map(({ output }) => output));

withLayer(Image, {
  excludeTestServices: true,
  timeout: "10 minutes",
})((it) => {
  it.effect(
    "keeps its secret, its user, and the access tokens after a restart",
    () =>
      Effect.gen(function* () {
        const { container, url } = yield* start();

        const restart = Effect.promise(() => container.restart());

        yield* restart;

        const log = yield* outputOf("docker", ["logs", container.getId()]);

        const [code = "", codeAfterRestart] = Arr.filterMap(
          Str.split(log, "\n"),
          (line) => Result.fromNullishOr(setupCodeIn(line), () => line)
        );

        const token = yield* answerSetup(url, [
          owner.name,
          Str.toUpperCase(owner.email),
          Redacted.value(password),
          "wrong code",
          code,
          "",
        ]);

        yield* restart;

        const failure = yield* answerSetup(url, [
          owner.email,
          "wrong password",
          "",
        ]).pipe(Effect.flip);

        const secondToken = yield* answerSetup(url, [
          owner.email,
          Redacted.value(password),
          "",
        ]);

        assert.strictEqual(codeAfterRestart, code);

        assert.strictEqual(yield* connectAssistant(url, token), "louver");

        assert.strictEqual(yield* connectAssistant(url, secondToken), "louver");

        assert.instanceOf(failure, CommandFailed);
      }),
    60_000
  );

  it.effect(
    "a user creates an SDK key for an environment",
    () =>
      Effect.gen(function* () {
        const { container, url } = yield* start();
        const log = yield* outputOf("docker", ["logs", container.getId()]);

        const { call, signIn } = yield* connectTo(new URL(url));
        const email = EmailSchema.make(owner.email);

        yield* call("setup.run", {
          email,
          password,
          code: Redacted.make(setupCodeIn(log) ?? ""),
          name: NameSchema.make(owner.name),
        });

        yield* signIn({ email, password });

        const credentials = [owner.email, Redacted.value(password)];

        const failure = yield* Effect.flip(
          answer(sdkKey, { answers: credentials, url })
        );

        const { id: projectId } = yield* call("projects.create", {
          key: EntityKeySchema.make("shop"),
          name: NameSchema.make("Shop"),
        });

        yield* call("environments.create", {
          projectId,
          key: EntityKeySchema.make("production"),
          name: NameSchema.make("Production"),
        });

        const output = yield* answer(sdkKey, {
          answers: [...credentials, "", "", "", "Mail service"],
          url,
        });

        assert.instanceOf(failure, CommandFailed);

        assert.match(output, /louver_server_/u);
      }),
    60_000
  );

  it.effect(
    "only the server can read its data, also with a secret from outside",
    () =>
      Effect.gen(function* () {
        const { container, url } = yield* start({ AUTH_SECRET: authSecret });
        const { call } = yield* connectTo(new URL(url));

        yield* call("setup.isDone", undefined);

        const databases = yield* dataOf(container, "-name", "*.sqlite");
        const readable = yield* dataOf(container, "-perm", "/077");

        assert.isNotEmpty(databases);

        assert.isEmpty(readable);
      }),
    60_000
  );

  it.effect(
    "an assistant cannot make the server connect to a private address",
    () =>
      Effect.gen(function* () {
        const { container, url } = yield* start();
        const server = yield* NodeSocketServer.make({ host, port: 0 });
        const connections = yield* Queue.unbounded<string>();

        yield* server
          .run(() => Queue.offer(connections, "connected"))
          .pipe(Effect.forkScoped);

        const { port: privatePort } = yield* Schema.decodeUnknownEffect(
          Address
        )(server.address);

        const { status } = yield* HttpClient.get(
          `${url}/louver/auth/oauth2/authorize`,
          {
            acceptJson: true,
            urlParams: {
              client_id: `https://${privateHost}:${privatePort}/client.json`,
              redirect_uri: "http://127.0.0.1/callback",
              response_type: "code",
            },
          }
        );

        yield* Effect.promise(() =>
          container.exec([
            "bash",
            "-c",
            `exec 3<>/dev/tcp/${privateHost}/${privatePort}`,
          ])
        );

        assert.strictEqual(status, HttpStatus.fromLiteral("BadRequest"));

        assert.deepStrictEqual(yield* Queue.takeAll(connections), [
          "connected",
        ]);
      }),
    60_000
  );

  it.effect.each([
    { env: ["AUTH_SECRET=short"], setting: "AUTH_SECRET" },
    { env: [secret, "APP_URL=http://flags.example.com"], setting: "APP_URL" },
    { env: [secret, "MAX_TOKEN_DAYS=1 year"], setting: "MAX_TOKEN_DAYS" },
  ])(
    "stops without a valid $setting, and names it",
    ({ env, setting }) =>
      Effect.gen(function* () {
        const output = yield* outputOf("docker", [
          "run",
          "--rm",
          ...Arr.map(env, (value) => `--env=${value}`),
          image,
        ]);

        assert.include(output, setting);
      }),
    60_000
  );
});
