import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Ref from "effect/Ref";
import type * as SqlClient from "effect/sql/SqlClient";
import type * as Statement from "effect/sql/Statement";

const tryPragma = (pragma: Statement.Statement<object>) =>
  pragma.values.pipe(
    Effect.map(([row]) => row?.[0]),
    Effect.orElseSucceed(Fn.constUndefined)
  );

/** Runs the effect about a second after another connection, also of another process, commits to the SQLite file. Many commits in this second run it once. The checks stop when the scope closes. A database in memory gets no checks. A file that is not in WAL mode gets none either, because each check could block the app until a writer is done. */
export const onCommitOfOthers = (
  sql: SqlClient.SqlClient,
  run: Effect.Effect<unknown>
) =>
  Effect.gen(function* () {
    const journalMode = yield* tryPragma(sql`PRAGMA journal_mode`);

    if (journalMode !== "wal") {
      return;
    }

    const readVersion = tryPragma(sql`PRAGMA data_version`);
    const firstVersion = yield* readVersion;
    const latest = yield* Ref.make(firstVersion);

    yield* Effect.gen(function* () {
      const version = yield* readVersion;
      const before = yield* Ref.getAndSet(latest, version);

      if (version !== before) {
        yield* run;
      }
    }).pipe(Effect.delay("1 second"), Effect.forever, Effect.forkScoped);
  }).pipe(Effect.withTracerEnabled(false));
