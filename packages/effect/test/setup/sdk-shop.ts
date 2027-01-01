import type * as Louver from "@louver/effect/Louver";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";

import { createMemory, startServer } from "./app.ts";
import { createKeys } from "./sdk.ts";

const oneAfterTheOther = { concurrency: 1 } as const;

/** Starts an app that has an SDK key of each kind. `database` is for more servers of this app, and `loads` counts how often they load the flags. */
export const openShop = Effect.gen(function* () {
  const { database } = createMemory();
  const app = yield* startServer(database);
  const people = app.as({ id: "1", role: "admin" });
  let loads = 0;

  return {
    ...app,
    database: {
      load: Effect.suspend(() => {
        loads += 1;

        return database.load;
      }),
      save: database.save,
    },
    keys: yield* createKeys(people),
    loads: () => loads,
    people,
  };
});

/** What `openShop` returns. */
export type Shop = Effect.Success<typeof openShop>;

/** Deletes all SDK keys of the app. */
export const deleteKeys = Effect.fnUntraced(function* ({
  deleteSdkKey,
  read,
}: Pick<Louver.Editor, "deleteSdkKey" | "read">) {
  const { sdkKeys } = yield* read;

  yield* Effect.forEach(
    Record.keys(sdkKeys),
    (id) => deleteSdkKey(id),
    oneAfterTheOther
  );
});
