import { PostgreSqlContainer } from "@testcontainers/postgresql";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

const user = "postgres";

const start = Effect.acquireRelease(
  Effect.promise(() =>
    new PostgreSqlContainer("postgres:18-alpine")
      .withCommand(["postgres", "-c", "fsync=off"])
      .withDatabase(user)
      .withEnvironment({ POSTGRES_HOST_AUTH_METHOD: "trust" })
      .withUsername(user)
      .start()
  ),
  (container) => Effect.promise(() => container.stop())
);

export class PostgresServer extends Context.Service<PostgresServer>()(
  "@louver/db/test/setup/postgres-server/PostgresServer",
  {
    make: Effect.gen(function* () {
      const container = yield* start;
      const address = `${container.getHost()}:${container.getPort()}`;

      return {
        execute: Effect.fnUntraced(function* (
          database: string,
          statement: string
        ) {
          const { exitCode, output } = yield* Effect.promise(() =>
            container.exec([
              "psql",
              `--username=${user}`,
              `--dbname=${database}`,
              "--set=ON_ERROR_STOP=1",
              `--command=${statement}`,
            ])
          );

          if (exitCode !== 0) {
            return yield* new Cause.UnknownError(output, "psql failed");
          }

          return output;
        }),
        urlOf: (role: string, database: string) =>
          Redacted.make(`postgres://${role}@${address}/${database}`),
      };
    }),
  }
) {
  static readonly layer = Layer.effect(this, this.make);
}
