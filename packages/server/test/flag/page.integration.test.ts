import { assert } from "@effect/vitest";
import { FlagIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import { Database } from "@louver/db/database";
import { Flags } from "@louver/server/flags";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Str from "effect/String";

import { onEachDatabase, onPostgres } from "../setup/databases.ts";
import { readWhileWriting } from "../setup/read-while-writing.ts";
import {
  Services,
  checkout,
  createProject,
  createShop,
  named,
  serving,
} from "../setup/shop.ts";

const createFlag = Effect.fnUntraced(function* (
  flag: Pick<typeof checkout, "key" | "name"> &
    Partial<Pick<typeof checkout, "tags">>,
  projectId: Effect.Success<typeof createShop>["projectId"]
) {
  const flags = yield* Flags;

  return yield* flags.create({ ...checkout, tags: [], ...flag, projectId });
});

const keysOf = ({
  flags,
}: Effect.Success<ReturnType<(typeof Flags)["Service"]["page"]>>) =>
  Arr.map(flags, ({ key }) => String(key));

onEachDatabase(Services, (it) => {
  it.effect("the pages of a search show every match once, sorted by key", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { insert, tables } = yield* Database;
      const { createdAt, id: projectId } = yield* createProject;

      const keys = Arr.makeBy(51, (index) =>
        EntityKeySchema.make(`flag-${Str.padStart(2, "0")(String(index))}`)
      );

      yield* insert(tables.flags).values(
        Arr.map(
          [EntityKeySchema.make("search"), ...Arr.reverse(keys)],
          (key) => ({
            ...checkout,
            ...named(key),
            createdAt,
            id: FlagIdSchema.make(SecureRandom.uuidV7Unsafe()),
            projectId,
            revision: 1,
            salt: "salt",
          })
        )
      );

      const first = yield* flags.page({ projectId, search: "flag" });

      assert.deepStrictEqual(
        [keysOf(first), first.nextAfter, first.total],
        [Arr.take(keys, 50), keys[49], 51]
      );

      const second = yield* flags.page({
        after: first.nextAfter,
        search: "flag",
        projectId,
      });

      assert.deepStrictEqual(
        [keysOf(second), second.nextAfter, second.total],
        [Arr.drop(keys, 50), undefined, 51]
      );

      const afterDeletedFlag = yield* flags.page({
        after: EntityKeySchema.make("flag-49-deleted"),
        search: "flag",
        projectId,
      });

      assert.deepStrictEqual(afterDeletedFlag, second);
    })
  );

  it.effect("a flag names the environments in which it is on", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction, inStaging, projectId } = yield* createShop;

      yield* createFlag(named("search"), projectId);

      yield* Effect.forEach(
        [inStaging, inProduction],
        (ref) =>
          flags.saveConfig({
            ...ref,
            config: serving("on"),
            expectedRevision: 0,
          }),
        { concurrency: 1 }
      );

      const onInBoth = yield* flags.page({ projectId });

      yield* flags.saveConfig({
        ...inProduction,
        config: { ...serving("on"), on: false },
        expectedRevision: 1,
      });

      const onInStaging = yield* flags.page({ projectId });

      assert.deepStrictEqual(
        Arr.map([onInBoth, onInStaging], (page) =>
          Arr.map(page.flags, ({ onIn }) => Arr.join(onIn, ", "))
        ),
        [
          ["production, staging", ""],
          ["staging", ""],
        ]
      );
    })
  );

  it.effect("a flag tells when it was created and last configured", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { tables, update } = yield* Database;

      const { flag, inProduction, inStaging, projectId } = yield* createShop;

      const { createdAt } = yield* createFlag(named("search"), projectId);

      const configureAt = Effect.fnUntraced(function* (
        ref: typeof inStaging,
        isOn: boolean,
        { expectedRevision, time }: { expectedRevision: number; time: string }
      ) {
        yield* flags.saveConfig({
          ...ref,
          config: { ...serving("on"), on: isOn },
          expectedRevision,
        });

        yield* update(tables.flagRevisions)
          .set({ createdAt: DateTime.toDateUtc(DateTime.makeUnsafe(time)) })
          .where(eq(tables.flagRevisions.environmentId, ref.environmentId));
      });

      const readTimes = Effect.map(flags.page({ projectId }), (page) =>
        Arr.map(page.flags, (one) => [one.createdAt, one.configuredAt])
      );

      const production = "2030-03-04T00:00:00.000Z";
      const staging = "2030-05-06T00:00:00.000Z";

      yield* configureAt(inProduction, false, {
        expectedRevision: 0,
        time: production,
      });

      yield* configureAt(inStaging, true, {
        expectedRevision: 0,
        time: "2030-01-02T00:00:00.000Z",
      });

      const newestInProduction = yield* readTimes;

      yield* configureAt(inStaging, true, {
        expectedRevision: 1,
        time: staging,
      });

      const newestInStaging = yield* readTimes;

      const expected = (time: string) => [
        [flag.createdAt, DateTime.toDateUtc(DateTime.makeUnsafe(time))],
        [createdAt, undefined],
      ];

      assert.deepStrictEqual(
        [newestInProduction, newestInStaging],
        [expected(production), expected(staging)]
      );
    })
  );

  it.effect("a search finds words of the key, the name and the tags", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { id: projectId } = yield* createProject;

      yield* createFlag(
        {
          key: EntityKeySchema.make("new-checkout"),
          name: NameSchema.make("Neue Übersicht"),
          tags: ["payment", "team shop"],
        },
        projectId
      );

      yield* createFlag(
        { ...named("dark-mode"), tags: ["team shop", "colors"] },
        projectId
      );

      const find = (search: string) =>
        flags.page({ projectId, search }).pipe(Effect.map(keysOf));

      const found = yield* Effect.all(
        {
          everyWord: find("shop übersicht new"),
          noWord: find(" "),
          otherSpelling: find("New_Checkout UBERSICHT pay"),
          oneWordMissing: find("dark payment"),
          tag: find("team shop"),
        },
        { concurrency: 1 }
      );

      assert.deepStrictEqual(found, {
        everyWord: ["new-checkout"],
        noWord: ["dark-mode", "new-checkout"],
        otherSpelling: ["new-checkout"],
        oneWordMissing: [],
        tag: ["dark-mode", "new-checkout"],
      });

      const { tags } = yield* flags.page({ projectId, search: "payment" });

      assert.deepStrictEqual(tags, ["team shop", "colors", "payment"]);
    })
  );
});

onPostgres(Services, (it) => {
  it.effect("a flag and its environments are always from the same state", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { tables, update } = yield* Database;
      const { inProduction, projectId } = yield* createShop;

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("on"),
        expectedRevision: 0,
      });

      const read = Effect.gen(function* () {
        const page = yield* flags.page({ projectId });
        const [flag] = page.flags;

        assert.deepStrictEqual(
          [flag?.tags, flag?.onIn],
          [page.tags, page.tags]
        );
      });

      yield* readWhileWriting(
        read,
        Effect.fnUntraced(function* (count) {
          yield* update(tables.flags).set({ tags: [String(count)] });

          yield* update(tables.environments)
            .set({ key: EntityKeySchema.make(String(count)) })
            .where(eq(tables.environments.id, inProduction.environmentId));
        })
      );
    })
  );
});
