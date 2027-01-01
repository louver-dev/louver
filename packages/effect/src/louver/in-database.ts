import { takePerson } from "@louver/core/change/step";
import type { Person } from "@louver/core/change/step";
import * as Effect from "effect/Effect";
import * as Latch from "effect/Latch";

import type { DatabaseOptions } from "#effect/database/database-options.ts";

import { changeDatabase } from "./change-database.ts";
import { editorOf } from "./editor.ts";
import { followDatabase } from "./follow-database.ts";

const defaultRefreshSeconds = 5;

/**
 * Reads and changes the flags in the database of an app.
 *
 * @returns The functions that change the flags, and the newest flags. `closed` waits until the layer ends.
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

  const closed = yield* Latch.make();

  yield* Effect.addFinalizer(() => closed.open);

  const { change, inTurn } = yield* changeDatabase(followed, database.save);

  return {
    changes: {
      as: (person: Person) => {
        const taken = takePerson(person);

        return editorOf({
          inTurn,
          change: (step) => change(taken, step),
          loadSaved: followed.loadSaved,
        });
      },
      refresh: Effect.asVoid(followed.refresh),
    },
    source: { ...followed, closed: closed.await },
  };
});
