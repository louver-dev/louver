import { NodeServices } from "@effect/platform-node";
import { Context, Effect, Layer, Redacted, Schedule } from "effect";
import { uuidV7Unsafe } from "effect/crypto/SecureRandom";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

const docker = Effect.fnUntraced(function* (...args: readonly string[]) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const output = yield* spawner.string(ChildProcess.make("docker", args));

  return output.trim();
});

export class PostgresServer extends Context.Service<PostgresServer>()(
  "@louver/db/test/setup/postgres-server/PostgresServer",
  {
    make: Effect.gen(function* () {
      const name = `louver-db-test-${uuidV7Unsafe()}`;

      yield* Effect.acquireRelease(
        docker(
          "run",
          "--detach",
          "--rm",
          "--env=POSTGRES_HOST_AUTH_METHOD=trust",
          `--name=${name}`,
          "--publish=127.0.0.1::5432",
          "postgres:18-alpine"
        ),
        () => Effect.orDie(docker("rm", "--force", "--volumes", name))
      );

      yield* docker("exec", name, "pg_isready", "--host=127.0.0.1").pipe(
        Effect.filterOrFail((output) =>
          output.endsWith("accepting connections")
        ),
        Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 300 })
      );

      const address = yield* docker("port", name, "5432/tcp");

      return (user: string, database: string) =>
        Redacted.make(`postgres://${user}@${address}/${database}`);
    }),
  }
) {
  static readonly layer = Layer.effect(this, this.make).pipe(
    Layer.provide(NodeServices.layer)
  );
}
