import { assert, layer as withLayer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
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

const start = Effect.acquireRelease(
  Effect.promise(() =>
    new GenericContainer(image)
      .withEnvironment(settings)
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
    "says which setting is missing, and stops",
    () =>
      Effect.gen(function* () {
        const output = yield* outputOf("docker", [
          "run",
          "--rm",
          `--env=APP_URL=${settings.APP_URL}`,
          image,
        ]);

        assert.include(output, "AUTH_SECRET");
      }),
    60_000
  );
});
