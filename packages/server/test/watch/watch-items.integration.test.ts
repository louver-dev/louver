import { assert, vi } from "@effect/vitest";
import { FlagIdSchema } from "@louver/contracts/id";
import { Flags } from "@louver/server/flags";
import { LiveFlags } from "@louver/server/live-flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as MutableRef from "effect/MutableRef";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { rememberItems } from "#server/watch/remember-items.ts";
import { watchItems } from "#server/watch/watch-items.ts";
import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  createShop,
  editFlag,
  isDefect,
  testers,
} from "#test/setup/shop.ts";
import { spyOnDatabase } from "#test/setup/spied-database.ts";

const FlagRevision = Schema.Struct({
  id: FlagIdSchema,
  revision: Schema.Int,
});

onSqlite(Services, (it) => {
  it.effect("while nothing changes, the lists are not read again", () =>
    Effect.gen(function* () {
      const segments = yield* Segments;
      const { projectId } = yield* createShop;
      const { provideTo, snapshots } = yield* spyOnDatabase;

      const seen = yield* Effect.gen(function* () {
        const { watch } = yield* LiveFlags;
        const parts = [{ part: "segments" }] as const;

        const events = yield* watch({ parts, projectId }).pipe(
          Stream.filter((event) => "version" in event),
          Stream.map(({ _tag }) => _tag),
          Stream.toQueue({ capacity: "unbounded" })
        );

        const first = yield* Queue.take(events);
        const readsAtFirst = snapshots.mock.calls.length;

        yield* TestClock.adjust("4 minutes");

        const readsLater = snapshots.mock.calls.length;

        yield* segments.create({ ...testers, projectId });

        return {
          afterSave: yield* Queue.take(events),
          first,
          readsAtFirst,
          readsLater,
        };
      }).pipe(provideTo(LiveFlags.layer));

      assert.deepStrictEqual(seen, {
        afterSave: "SegmentsChanged",
        first: "SegmentsSnapshot",
        readsAtFirst: 1,
        readsLater: 1,
      });
    }).pipe(Effect.provide(TestClock.layer()))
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

      const remembered = yield* rememberItems({
        item: FlagRevision,
        read: Effect.fnUntraced(function* () {
          const items = yield* flags.list(projectId);

          yield* change;

          return { items, revisions: null };
        }),
      });

      const watch = yield* watchItems(remembered);

      const events = yield* watch(projectId, undefined).pipe(
        Stream.map(({ items }) => Arr.map(items, ({ revision }) => revision)),
        Stream.toQueue({ capacity: "unbounded" })
      );

      const revisions = yield* Queue.takeN(events, 2);

      assert.deepStrictEqual(revisions, [[1], [2]]);
    }).pipe(Effect.provide(Digest.layerWebCrypto))
  );

  it.effect("finds the newest items without a look at the older ones", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, projectId } = yield* createShop;
      const digest = yield* Digest.Digest;
      const hashed = vi.spyOn(digest, "digestHex");

      const { latest, withVersion } = yield* rememberItems({
        item: FlagRevision,
        read: () =>
          Effect.map(flags.list(projectId), (items) => ({
            items,
            revisions: null,
          })),
      }).pipe(Effect.provideService(Digest.Digest, digest));

      yield* latest(projectId);

      yield* editFlag({ flagId: flag.id, projectId }, { tags: ["new"] });

      const { overview } = yield* latest(projectId);
      const version = yield* overview.version;
      const found = yield* withVersion(projectId, version);

      assert.deepStrictEqual(found, Option.some(overview));

      assert.strictEqual(hashed.mock.calls.length, 1);
    }).pipe(Effect.provide(Digest.layerWebCrypto))
  );

  it.effect("a version that failed once can be asked for again", () =>
    Effect.gen(function* () {
      const { projectId } = yield* createShop;
      const isWell = MutableRef.make(false);

      const { latest } = yield* rememberItems({
        item: Schema.Struct({ id: Schema.String }).check(
          Schema.makeFilter(() => MutableRef.get(isWell))
        ),
        read: () =>
          Effect.succeed({ items: [{ id: "checkout" }], revisions: null }),
      });

      const { overview: atFirst } = yield* latest(projectId);
      const isBroken = yield* isDefect(atFirst.version);

      MutableRef.set(isWell, true);

      const { overview } = yield* latest(projectId);
      const isStillBroken = yield* isDefect(overview.version);

      assert.deepStrictEqual([isBroken, isStillBroken], [true, false]);
    }).pipe(Effect.provide(Digest.layerWebCrypto))
  );
});
