import * as SqliteClient from "@effect/sql-sqlite-do/SqliteClient";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Record from "effect/Record";
import type * as Scope from "effect/Scope";
import type * as SqlClient from "effect/sql/SqlClient";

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
        Scope.Scope | SqlClient.SqlClient | SqliteClient.SqliteClient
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
