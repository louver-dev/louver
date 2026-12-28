import { assert } from "@effect/vitest";
import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import { Database } from "@louver/db/database";
import { Flags } from "@louver/server/flags";
import { Rulesets } from "@louver/server/rulesets";
import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { onEachDatabase, onPostgres } from "../../setup/databases.ts";
import { createShop, serving } from "../../setup/shop.ts";
import { Watching, watchedLists } from "../../setup/watched-lists.ts";

const shownIn = (
  lists: Pick<Effect.Success<ReturnType<typeof watchedLists>>, "flags">,
  environmentId: EnvironmentId
) =>
  Arr.flatMap(lists.flags, ({ environments }) =>
    Arr.flatMap(
      environments,
      ({ environmentId: id, fallthrough, lastChange, revision }) =>
        id === environmentId
          ? [
              {
                fallthrough,
                revision,
                savedAt: lastChange?.createdAt.getTime(),
              },
            ]
          : []
    )
  );

const shown = (variant: string, revision: number) => [
  { revision, fallthrough: serving(variant).fallthrough, savedAt: 0 },
];

const saveAfterRollback = Effect.fnUntraced(function* <A, E, R>(
  read: (projectId: ProjectId) => Effect.Effect<A, E, R>
) {
  const flags = yield* Flags;
  const { transaction } = yield* Database;
  const { inProduction, projectId } = yield* createShop;
  const { environmentId } = inProduction;
  const uncommitted = yield* Ref.make<ReturnType<typeof shownIn>>([]);

  const save = (variant: string) =>
    flags.saveConfig({
      ...inProduction,
      config: serving(variant),
      expectedRevision: 0,
    });

  const overview = Effect.map(flags.overview(projectId), (list) =>
    shownIn({ flags: list }, environmentId)
  );

  yield* watchedLists(projectId);

  yield* save("beta").pipe(
    Effect.andThen(read(projectId)),
    Effect.andThen(overview),
    Effect.flatMap((list) => Ref.set(uncommitted, list)),
    Effect.andThen(Effect.fail(new Cause.NoSuchElementError())),
    transaction,
    Effect.flip
  );

  yield* save("on");

  const lists = yield* watchedLists(projectId);

  assert.deepStrictEqual(
    {
      list: shownIn(lists, environmentId),
      overview: yield* overview,
      uncommitted: yield* Ref.get(uncommitted),
    },
    {
      list: shown("on", 1),
      overview: shown("on", 1),
      uncommitted: shown("beta", 1),
    }
  );
});

onEachDatabase(Watching, (it) => {
  it.effect("the second of two saves at the same time wins", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { changes } = yield* Rulesets;
      const { inProduction, projectId } = yield* createShop;
      const { environmentId } = inProduction;

      const rules = yield* Stream.toQueue(changes(environmentId), {
        capacity: "unbounded",
      });

      yield* Queue.take(rules);

      const saveAndRead = Effect.fnUntraced(function* (
        variant: string,
        expectedRevision: number
      ) {
        yield* flags.saveConfig({
          ...inProduction,
          config: serving(variant),
          expectedRevision,
        });

        const ruleset = yield* Queue.take(rules);
        const lists = yield* watchedLists(projectId);

        return {
          list: shownIn(lists, environmentId),
          served: ruleset.flags["checkout"]?.fallthrough,
        };
      });

      const first = yield* saveAndRead("beta", 0);
      const second = yield* saveAndRead("on", 1);

      assert.deepStrictEqual(
        [first, second],
        [
          { list: shown("beta", 1), served: serving("beta").fallthrough },
          { list: shown("on", 2), served: serving("on").fallthrough },
        ]
      );
    }).pipe(Effect.scoped, Effect.provide(TestClock.layer()))
  );

  it.effect(
    "a read in a transaction that rolls back leaves nothing behind",
    () =>
      saveAfterRollback(() => Effect.void).pipe(
        Effect.provide(TestClock.layer())
      )
  );
});

onPostgres(Watching, (it) => {
  it.effect(
    "a list that starts in a transaction that rolls back stays right",
    () =>
      saveAfterRollback(watchedLists).pipe(Effect.provide(TestClock.layer()))
  );
});
