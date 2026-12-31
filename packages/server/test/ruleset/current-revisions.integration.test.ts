import { assert, expect, layer as withLayer } from "@effect/vitest";
import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import { Database } from "@louver/db/database";
import type { LouverDatabase } from "@louver/db/louver-database";
import { Workerd } from "@louver/db/test-workerd";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Rulesets } from "@louver/server/rulesets";
import { Segments } from "@louver/server/segments";
import { eq, sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Queue from "effect/Queue";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Struct from "effect/Struct";
import { createTrace } from "vitest-spock";

import { backUp } from "#test/setup/backup.ts";
import { onEachDatabase, onSqlite } from "#test/setup/databases.ts";
import { WriteSchema, writerOf } from "#test/setup/random-writes.ts";
import {
  checkout,
  createShop,
  createTesters,
  isDefect,
  named,
  serving,
  servingSegment,
  testers,
  withMembers,
} from "#test/setup/shop.ts";
import { Watching, firstOf, watchedLists } from "#test/setup/watched-lists.ts";

const entry = `${import.meta.dirname}/../setup/durable-object.ts`;

const newLists = (projectId: ProjectId) =>
  watchedLists(projectId).pipe(Effect.provide(Watching, { local: true }));

const watchedRules = Effect.fnUntraced(function* (
  environmentId: EnvironmentId
) {
  const { changes } = yield* Rulesets;

  yield* changes(environmentId).pipe(Stream.runDrain, Effect.forkScoped);

  yield* firstOf(changes(environmentId));

  const isUpToDate = Effect.gen(function* () {
    const expected = yield* Effect.flatMap(Rulesets, (rulesets) =>
      firstOf(rulesets.changes(environmentId))
    ).pipe(Effect.provide(Rulesets.layer, { local: true }));

    yield* changes(environmentId).pipe(
      Stream.filter(Equal.equals(expected)),
      firstOf,
      Effect.timeout("10 seconds")
    );
  });

  return { isUpToDate };
});

onEachDatabase(Watching, (it) => {
  it.effect.prop(
    "after any changes, a reader knows the same as a new one",
    [Schema.Array(WriteSchema).check(Schema.isMinLength(20))],
    ([writes]) =>
      Effect.gen(function* () {
        const environments = yield* Environments;
        const { inProduction, projectId } = yield* createShop;
        const { environmentId } = inProduction;
        const write = yield* writerOf(projectId);
        const { isUpToDate } = yield* watchedRules(environmentId);

        yield* watchedLists(projectId);

        yield* Effect.forEach(
          writes,
          Effect.fnUntraced(function* (next) {
            yield* write(next);

            if (next.isRead) {
              const known = yield* watchedLists(projectId);
              const expected = yield* newLists(projectId);

              assert.deepStrictEqual(known, expected);

              const left = yield* environments.list(projectId);
              const ids = Arr.map(left, Struct.get("id"));

              if (Arr.contains(ids, environmentId)) {
                yield* isUpToDate;
              }
            }
          }),
          { concurrency: 1, discard: true }
        );
      }).pipe(Effect.scoped),
    { arbitrary: { runs: 10 }, timeout: 60_000 }
  );

  it.effect("a restored backup with the same revisions follows the model", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, inProduction, projectId } = yield* createShop;

      const search = yield* flags.create({
        ...checkout,
        ...named("search"),
        projectId,
      });

      const { environmentId } = inProduction;

      const save = (on: boolean) =>
        Effect.flatMap(flags.getConfig(inProduction), ({ revision }) =>
          flags.saveConfig({
            ...inProduction,
            config: { ...serving("on"), on },
            expectedRevision: revision,
          })
        );

      const rules = Effect.map(
        flags.getConfig(inProduction),
        ({ config, revision }) => ({ on: config.on, revision })
      );

      const known = Effect.gen(function* () {
        const { flags: list } = yield* watchedLists(projectId);

        const { environments } = yield* Effect.fromOption(
          Arr.findFirst(list, ({ id }) => id === flag.id)
        );

        const shown = yield* Effect.fromOption(
          Arr.findFirst(
            environments,
            ({ environmentId: id }) => id === environmentId
          )
        );

        return Struct.pick(shown, ["on", "revision"]);
      });

      const trace = createTrace({ known: yield* known, rules: yield* rules });

      const step = Effect.fnUntraced(function* (
        action: string,
        args: readonly (boolean | number)[],
        run: Effect.Effect<unknown, { readonly _tag: string }, LouverDatabase>
      ) {
        yield* run;

        trace.step(action, [...args], { rules: yield* rules });
      });

      const read = Effect.gen(function* () {
        trace.step("read", { known: yield* known });
      });

      yield* step("save", [true, 0], save(true));

      yield* read;

      const { restore } = yield* backUp(projectId);

      trace.step("back_up", {});

      yield* step("save", [true, 1], save(true));

      yield* read;

      yield* step("restore", [], restore);

      yield* step("save", [false, 2], save(false));

      yield* read;

      yield* step(
        "save_other",
        [],
        flags.saveConfig({
          ...inProduction,
          config: serving("on"),
          expectedRevision: 0,
          flagId: search.id,
        })
      );

      yield* read;

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/known-revisions.spock", {
          maxStutters: 0,
          model: "known",
          requireAllActions: true,
          requireFields: [
            "known.on",
            "known.revision",
            "rules.on",
            "rules.revision",
          ],
        })
      );
    })
  );
});

onSqlite(Watching, (it) => {
  it.effect("a change loads only the configurations that somebody saved", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const db = yield* Database;
      const { changes } = yield* Rulesets;

      const { inProduction, projectId, segmentInProduction } =
        yield* createTesters;

      const other = yield* flags.create({
        ...checkout,
        ...named("search"),
        projectId,
      });

      const others = yield* segments.create({
        ...testers,
        ...named("others"),
        projectId,
      });

      yield* flags.saveConfig({
        ...inProduction,
        config: servingSegment("testers"),
        expectedRevision: 0,
      });

      yield* segments.saveConfig({
        ...segmentInProduction,
        config: withMembers("ada"),
        expectedRevision: 0,
      });

      yield* watchedLists(projectId);

      const rules = yield* Stream.toQueue(changes(inProduction.environmentId), {
        capacity: "unbounded",
      });

      yield* Queue.take(rules);

      const unreadable = { config: sql`'{"on":"unreadable"}'` };

      const { flagRevisions, segmentRevisions } = db.tables;

      yield* db
        .update(flagRevisions)
        .set(unreadable)
        .where(eq(flagRevisions.environmentId, inProduction.environmentId));

      yield* db
        .update(segmentRevisions)
        .set(unreadable)
        .where(eq(segmentRevisions.environmentId, inProduction.environmentId));

      const areUnreadable = yield* Effect.all(
        [
          isDefect(flags.getConfig(inProduction)),
          isDefect(segments.getConfig(segmentInProduction)),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(areUnreadable, [true, true]);

      yield* segments.saveConfig({
        ...segmentInProduction,
        config: withMembers("bob"),
        environmentId: inProduction.environmentId,
        segmentId: others.id,
        expectedRevision: 0,
      });

      yield* Queue.take(rules);

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("beta"),
        expectedRevision: 0,
        flagId: other.id,
      });

      const { flags: served, segments: groups } = yield* Queue.take(rules);
      const lists = yield* watchedLists(projectId);

      assert.deepStrictEqual<unknown>(
        {
          groups,
          lists: Arr.map(
            [...lists.flags, ...lists.segments],
            ({ environments }) => environments[0]?.revision
          ),
          served: Record.map(served, ({ fallthrough, rules: { length } }) => ({
            fallthrough,
            rules: length,
          })),
        },
        {
          groups: { others: withMembers("bob"), testers: withMembers("ada") },
          lists: [1, 1, 1, 1],
          served: {
            checkout: { fallthrough: serving("on").fallthrough, rules: 1 },
            search: { fallthrough: serving("beta").fallthrough, rules: 0 },
          },
        }
      );
    })
  );
});

withLayer(Workerd.layer(entry), { excludeTestServices: true })(
  "a list in a Durable Object",
  (it) => {
    it.effect("shows many new configurations that arrive together", () =>
      Effect.gen(function* () {
        const run = yield* Workerd;

        const failure = yield* run("many new configurations");

        assert.strictEqual(failure, "");
      })
    );
  }
);
