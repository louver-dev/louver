import { assert } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";
import { GenericContainer, Wait } from "testcontainers";

const startServer = Effect.fnUntraced(function* ({
  container,
  message,
  port,
  times = 1,
}: {
  readonly container: GenericContainer;
  readonly message: string;
  readonly port: number;
  readonly times?: number;
}) {
  const server = yield* Effect.acquireRelease(
    Effect.promise(() =>
      container
        .withExposedPorts(port)
        .withWaitStrategy(Wait.forLogMessage(message, times))
        .start()
    ),
    (started) => Effect.promise(() => started.stop())
  );

  return {
    address: `${server.getHost()}:${server.getMappedPort(port)}`,
    exec: (command: readonly string[]) =>
      Effect.promise(() => server.exec([...command])),
  };
});

/** Real databases in containers. `mongo` makes an empty database and returns its address, which asks MongoDB not to confirm writes. `postgres` also runs the SQL in it. */
export class Databases extends Context.Service<Databases>()(
  "@louver/effect/test/setup/databases",
  {
    make: Effect.gen(function* () {
      const postgres = yield* startServer({
        container: new GenericContainer(
          "postgres:18.7-alpine3.23"
        ).withEnvironment({ POSTGRES_PASSWORD: "test" }),
        message: "ready to accept connections",
        port: 5432,
        times: 2,
      });

      const mongo = yield* startServer({
        container: new GenericContainer("mongo:8.0.40"),
        message: "Waiting for connections",
        port: 27_017,
      });

      const query = Effect.fnUntraced(function* (
        database: string,
        sql: string
      ) {
        const { exitCode, output } = yield* postgres.exec([
          "psql",
          "--username=postgres",
          `--dbname=${database}`,
          `--command=${sql}`,
        ]);

        assert.strictEqual(exitCode, 0, output);
      });

      const names = yield* Ref.make(0);

      const nextName = Ref.updateAndGet(names, Num.increment).pipe(
        Effect.map((count) => `app_${count}`)
      );

      return {
        mongo: Effect.map(
          nextName,
          (name) => `mongodb://${mongo.address}/${name}?w=0`
        ),
        postgres: Effect.fnUntraced(function* (sql: string) {
          const name = yield* nextName;

          yield* query("postgres", `create database ${name}`);

          yield* query(name, sql);

          return `postgres://postgres:test@${postgres.address}/${name}`;
        }),
      };
    }),
  }
) {
  static readonly layer = Layer.effect(Databases, Databases.make);
}
