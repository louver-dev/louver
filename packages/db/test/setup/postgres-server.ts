import { NodeServices } from "@effect/platform-node";
import {
  Cause,
  Context,
  Effect,
  Layer,
  Redacted,
  Schedule,
  Stream,
} from "effect";
import { uuidV7Unsafe } from "effect/crypto/SecureRandom";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

const docker = (...args: readonly string[]) =>
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const child = yield* spawner.spawn(ChildProcess.make("docker", args));
    const output = yield* child.all.pipe(Stream.decodeText(), Stream.mkString);

    return (yield* child.exitCode) === 0
      ? output.trim()
      : yield* new Cause.UnknownError(output, "docker failed");
  }).pipe(Effect.scoped);

export class PostgresServer extends Context.Service<PostgresServer>()(
  "@louver/db/test/setup/postgres-server/PostgresServer",
  {
    make: Effect.gen(function* () {
      const context =
        yield* Effect.context<ChildProcessSpawner.ChildProcessSpawner>();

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
        Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 300 })
      );

      const address = yield* docker("port", name, "5432/tcp");

      return {
        execute: (database: string, statement: string) =>
          docker(
            "exec",
            name,
            "psql",
            "--username=postgres",
            `--dbname=${database}`,
            "--set=ON_ERROR_STOP=1",
            `--command=${statement}`
          ).pipe(Effect.provide(context)),
        urlOf: (user: string, database: string) =>
          Redacted.make(`postgres://${user}@${address}/${database}`),
      };
    }),
  }
) {
  static readonly layer = Layer.effect(this, this.make).pipe(
    Layer.provide(NodeServices.layer)
  );
}
