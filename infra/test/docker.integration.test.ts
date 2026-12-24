import * as NodeSocketServer from "@effect/platform-node/NodeSocketServer";
import { assert, layer as withLayer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { GenericContainer, Wait } from "testcontainers";

import { isSetUp, setUp, setupCodeIn } from "./setup/first-user.ts";
import { Platform, outputOf, repository } from "./setup/repository.ts";

const image = "louver:test";
const port = 8080;

const settings = {
  APP_URL: "http://flags.localhost",
  AUTH_SECRET: Str.repeat("a", 32),
};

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

const start = Effect.acquireRelease(
  Effect.promise(() =>
    new GenericContainer(image)
      .withEnvironment(settings)
      .withExtraHosts([{ host: privateHost, ipAddress: "host-gateway" }])
      .withExposedPorts(port)
      .withWaitStrategy(Wait.forHealthCheck())
      .start()
  ),
  (container) => Effect.promise(() => container.stop())
);

withLayer(Image, {
  excludeTestServices: true,
  timeout: "10 minutes",
})((it) => {
  it.effect(
    "keeps its data after a restart",
    () =>
      Effect.gen(function* () {
        const container = yield* start;

        const url = () =>
          `http://${container.getHost()}:${container.getMappedPort(port)}`;

        assert.isFalse(yield* isSetUp(url()));

        const log = yield* outputOf("docker", ["logs", container.getId()]);

        yield* setUp(url(), setupCodeIn(log) ?? "");

        yield* Effect.promise(() => container.restart());

        assert.isTrue(yield* isSetUp(url()));
      }),
    60_000
  );

  it.effect(
    "an assistant cannot make the server connect to a private address",
    () =>
      Effect.gen(function* () {
        const container = yield* start;
        const server = yield* NodeSocketServer.make({ host, port: 0 });
        const connections = yield* Queue.unbounded<string>();

        yield* server
          .run(() => Queue.offer(connections, "connected"))
          .pipe(Effect.forkScoped);

        const { port: privatePort } = yield* Schema.decodeUnknownEffect(
          Address
        )(server.address);

        const { status } = yield* HttpClient.get(
          `http://${container.getHost()}:${container.getMappedPort(port)}/louver/auth/oauth2/authorize`,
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
    { env: [`APP_URL=${settings.APP_URL}`], setting: "AUTH_SECRET" },
    {
      env: [
        "APP_URL=http://flags.example.com",
        `AUTH_SECRET=${settings.AUTH_SECRET}`,
      ],
      setting: "APP_URL",
    },
    {
      env: [
        `APP_URL=${settings.APP_URL}`,
        `AUTH_SECRET=${settings.AUTH_SECRET}`,
        "MAX_TOKEN_DAYS=1 year",
      ],
      setting: "MAX_TOKEN_DAYS",
    },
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
