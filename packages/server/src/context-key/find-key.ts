import {
  PlacesChanged,
  UnwantedKeySchema,
} from "@louver/contracts/ruleset/key-places";
import { Database } from "@louver/db/database";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { digestMaker } from "#server/watch/digest.ts";

import { foundPlaces, nothingFound, withVersion } from "./found-places.ts";
import type { KeySource } from "./key-source.ts";

const looksAgain = 2;

const StateSchema = Schema.Struct({
  projects: Schema.Struct({ id: Schema.String, versionId: Schema.String }).pipe(
    Schema.Array
  ),
  unwanted: UnwantedKeySchema,
});

/**
 * Finds a key in all sources, without a transaction, so that other people can work meanwhile.
 *
 * A change during a search can move the key to a place that the search already passed. So `find` and `isGone` then search again, up to three times in all. If projects change each time, `find` fails with `PlacesChanged`, and `isGone` returns `false`. `stateFor` returns a digest that changes with every change in a project, and with the key.
 */
export const keyFinder = Effect.fnUntraced(function* (
  sources: readonly KeySource[]
) {
  const db = yield* Database;
  const digestOf = (yield* digestMaker)(StateSchema);
  const { projects } = db.tables;

  const stateFor = (unwanted: typeof UnwantedKeySchema.Type) =>
    db
      .select({ id: projects.id, versionId: projects.versionId })
      .from(projects)
      .orderBy(projects.id)
      .pipe(Effect.flatMap((rows) => digestOf({ projects: rows, unwanted })));

  const versionsWith = (unwanted: typeof UnwantedKeySchema.Type) =>
    Stream.fromIterable(sources).pipe(
      Stream.flatMap(({ inspect }) => inspect(unwanted))
    );

  const watched = <A, E, R>(
    unwanted: typeof UnwantedKeySchema.Type,
    search: Effect.Effect<A, E, R>
  ) =>
    Effect.gen(function* () {
      const state = yield* stateFor(unwanted);
      const result = yield* search;
      const after = yield* stateFor(unwanted);

      return { hasChanged: after !== state, result, state };
    });

  return {
    stateFor,
    find: Effect.fnUntraced(
      function* (unwanted: typeof UnwantedKeySchema.Type) {
        const found = yield* Stream.runFold(
          versionsWith(unwanted),
          () => nothingFound,
          withVersion
        );

        const mentions = yield* Stream.fromIterable(sources).pipe(
          Stream.flatMap((source) => source.mentions(unwanted)),
          Stream.runCollect
        );

        return { found, mentions };
      },
      (search, unwanted) =>
        watched(unwanted, search).pipe(
          Effect.repeat({
            times: looksAgain,
            while: ({ hasChanged }) => hasChanged,
          }),
          Effect.orDie,
          Effect.filterOrFail(
            ({ hasChanged }) => !hasChanged,
            () => new PlacesChanged()
          ),
          Effect.map(({ result, state }) => foundPlaces({ ...result, state }))
        )
    ),
    isGone: (unwanted: typeof UnwantedKeySchema.Type) =>
      versionsWith(unwanted).pipe(
        Stream.filter(({ loss }) => loss !== undefined),
        Stream.runHead,
        Effect.map(Option.isSome),
        (search) => watched(unwanted, search),
        Effect.repeat({
          times: looksAgain,
          while: ({ hasChanged, result: isLeft }) => hasChanged && !isLeft,
        }),
        Effect.map(({ hasChanged, result: isLeft }) => !hasChanged && !isLeft),
        Effect.orDie
      ),
  };
});
