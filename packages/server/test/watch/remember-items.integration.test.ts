import { assert } from "@effect/vitest";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { FlagOverviews } from "#server/flag/overviews.ts";
import { rememberItems } from "#server/watch/remember-items.ts";
import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  editFlag,
  named,
  testers,
} from "#test/setup/shop.ts";
import { spyOnDatabase } from "#test/setup/spied-database.ts";

onSqlite(Services, (it) => {
  it.effect("reads only after a change, and keeps what is the same", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { flag, projectId } = yield* createShop;
      const { provideTo, snapshots } = yield* spyOnDatabase;

      yield* flags.create({ ...checkout, ...named("search"), projectId });

      yield* Effect.gen(function* () {
        const { latest } = yield* FlagOverviews;
        const { items: atFirst } = yield* latest(projectId);
        const { items: again } = yield* latest(projectId);

        assert.strictEqual(again, atFirst);

        assert.strictEqual(snapshots.mock.calls.length, 1);

        yield* segments.create({ ...testers, projectId });

        const { items: afterOther } = yield* latest(projectId);

        assert.strictEqual(afterOther, atFirst);

        yield* editFlag({ flagId: flag.id, projectId }, { tags: ["new"] });

        const { items: afterEdit } = yield* latest(projectId);
        const before = new Set(atFirst);

        assert.deepStrictEqual(
          Arr.map(afterEdit, (item) => before.has(item)),
          [false, true]
        );
      }).pipe(provideTo(FlagOverviews.layer));
    })
  );

  it.effect("a change right after the items are read is not lost", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, projectId } = yield* createShop;

      const change = yield* Effect.cached(
        editFlag({ flagId: flag.id, projectId }, { tags: ["new"] }).pipe(
          Effect.provideService(Flags, flags),
          Effect.orDie
        )
      );

      const { latest } = yield* rememberItems(
        Effect.fnUntraced(function* () {
          const items = yield* flags.list(projectId);

          yield* change;

          return { items, revisions: null };
        })
      );

      const revisions = yield* latest(projectId).pipe(
        Effect.map(({ items }) => Arr.map(items, ({ revision }) => revision)),
        Effect.replicateEffect(2)
      );

      assert.deepStrictEqual(revisions, [[1], [2]]);
    })
  );
});
