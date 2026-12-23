import * as SqliteClient from "@effect/sql-sqlite-do/SqliteClient";
import type { Scope } from "effect";
import { Cause, Effect, Exit, Record } from "effect";
import type { SqlClient } from "effect/sql/SqlClient";

export type DurableObject = new (state: {
  readonly storage: NonNullable<SqliteClient.SqliteClientConfig["storage"]>;
}) => {
  readonly fetch: (request: Request) => Promise<Response>;
};

/** Creates a Durable Object class that runs a test by its name. Use `Workerd` to send the requests. */
export const durableObject = (
  tests: Readonly<
    Record<
      string,
      Effect.Effect<
        void,
        unknown,
        Scope.Scope | SqlClient | SqliteClient.SqliteClient
      >
    >
  >
) => {
  const run = Effect.fnUntraced(function* (
    { storage }: ConstructorParameters<DurableObject>[0],
    request: Request
  ) {
    const { searchParams } = new URL(request.url);

    const test = Record.get(tests, searchParams.get("test") ?? "");

    const exit = yield* Effect.fromOption(test).pipe(
      Effect.flatten,
      Effect.scoped,
      Effect.provide(SqliteClient.layer({ storage })),
      Effect.exit
    );

    return new Response(Exit.isSuccess(exit) ? "" : Cause.pretty(exit.cause));
  });

  const TestObject: DurableObject = class {
    readonly fetch: (request: Request) => Promise<Response>;

    constructor(state: ConstructorParameters<DurableObject>[0]) {
      this.fetch = (request) => Effect.runPromise(run(state, request));
    }
  };

  return TestObject;
};
