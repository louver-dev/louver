import { PostgreSqlContainer } from "@testcontainers/postgresql";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Scope from "effect/Scope";
import type { TestProject } from "vite-plus/test/node";

const start = Effect.acquireRelease(
  Effect.promise(() =>
    new PostgreSqlContainer("postgres:18-alpine")
      .withCommand([
        "postgres",
        "-c",
        "fsync=off",
        "-c",
        "max_connections=1000",
      ])
      .withEnvironment({ POSTGRES_HOST_AUTH_METHOD: "trust" })
      .withUsername("postgres")
      .start()
  ),
  (container) => Effect.promise(() => container.stop())
);

const scope = Scope.makeUnsafe();

/** Starts the Postgres server that all test files share. */
export const setup = ({ provide }: TestProject) =>
  start.pipe(
    Effect.tap((container) =>
      Effect.sync(() => {
        provide(
          "postgresAddress",
          `${container.getHost()}:${container.getPort()}`
        );
      })
    ),
    Effect.asVoid,
    Scope.provide(scope),
    Effect.runPromise
  );

export const teardown = () => Effect.runPromise(Scope.close(scope, Exit.void));
