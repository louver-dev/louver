import { assert } from "@effect/vitest";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Str from "effect/String";
import type { StartedTestContainer, TestContainer } from "testcontainers";
import { GenericContainer } from "testcontainers";

import { Platform, outputOf, repository } from "./repository.ts";

/** The id of the image that `infra/docker/Dockerfile` builds from this checkout. Each build has its own tag until the tests end, because Docker can delete an image when another build takes its tag. */
export class Image extends Context.Service<Image, string>()(
  "@louver/infra/test/setup/image"
) {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const tag = `louver:test-${SecureRandom.uuidV7Unsafe()}`;

      const id = yield* Effect.acquireRelease(
        spawner.string(
          ChildProcess.make(
            "docker",
            [
              "build",
              "--quiet",
              "--file=infra/docker/Dockerfile",
              `--tag=${tag}`,
              ".",
            ],
            { cwd: repository, stderr: "inherit" }
          )
        ),
        () =>
          Effect.ignore(
            spawner.string(
              ChildProcess.make("docker", ["image", "rm", "--force", tag])
            )
          )
      );

      assert.match(id, /^sha256:/u);

      return Str.trim(id);
    })
  ).pipe(Layer.provideMerge(Platform));
}

const isHere = (image: string) =>
  ChildProcessSpawner.ChildProcessSpawner.pipe(
    Effect.flatMap((spawner) =>
      spawner.exitCode(
        ChildProcess.make("docker", ["image", "inspect", "--format=.", image])
      )
    ),
    Effect.map((code) => code === 0)
  );

/** A container with an image from the internet. If Docker does not have the image, `docker pull` loads it, because Testcontainers does not say why that fails. */
export const containerFrom = Effect.fnUntraced(function* (image: string) {
  const isMissing = !(yield* isHere(image));

  if (isMissing) {
    const output = yield* outputOf("docker", ["pull", "--quiet", image]);
    const isLoaded = yield* isHere(image);

    assert.isTrue(isLoaded, output);
  }

  return new GenericContainer(image);
});

/** Starts a container that stops when the scope closes. */
export const startContainer = (container: TestContainer) =>
  Effect.acquireRelease(
    Effect.promise(() => container.start()),
    (running) => Effect.promise(() => running.stop())
  );

/** Creates a certificate that signs itself, and its key. The answer has both. */
export const createCertificate = (
  container: Pick<StartedTestContainer, "exec">,
  domain: string
) =>
  Effect.promise(() =>
    container.exec([
      "openssl",
      "req",
      "-x509",
      "-newkey=ec",
      "-pkeyopt=ec_paramgen_curve:P-256",
      "-nodes",
      `-subj=/CN=${domain}`,
      `-addext=subjectAltName=DNS:${domain}`,
      "-keyout=-",
      "-out=-",
    ])
  ).pipe(Effect.map(({ stdout }) => stdout));
