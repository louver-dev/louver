import * as Effect from "effect/Effect";

import type { DatabaseOptions, Person } from "#effect/database.ts";

import { changeDatabase } from "./change-database.ts";
import { editorOf } from "./editor.ts";
import { followDatabase } from "./follow-database.ts";
import { readerOf } from "./reader.ts";

const defaultRefreshSeconds = 5;

/**
 * Reads and changes the flags in the database of an app.
 *
 * @returns The functions of both services.
 */
export const inDatabase = Effect.fnUntraced(function* <
  LoadError,
  LoadServices,
  SaveError,
  SaveServices,
>({
  database,
  refreshSeconds = defaultRefreshSeconds,
}: DatabaseOptions<LoadError, LoadServices, SaveError, SaveServices>) {
  const followed = yield* followDatabase({
    load: database.load,
    refreshSeconds,
  });

  const { change, inTurn } = yield* changeDatabase(followed, database.save);

  return {
    changes: {
      as: (person: Person) =>
        editorOf({
          inTurn,
          change: (step) => change(person, step),
          loadSaved: followed.loadSaved,
        }),
      refresh: followed.refresh,
    },
    reader: readerOf(followed),
  };
});
