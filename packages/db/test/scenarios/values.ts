import assert from "node:assert/strict";

import { eq, sql } from "drizzle-orm";
import * as Cause from "effect/Cause";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

import type { Tables } from "../../src/database.ts";
import { Database } from "../../src/database.ts";
import { config, createFlag } from "./flag.ts";

const toJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

export const valueScenarios = {
  "values come back as they were written": Effect.gen(function* () {
    const { select, tables, update } = yield* Database;
    const { flag } = yield* createFlag;

    const written = {
      clientSide: false,
      createdAt: DateTime.toDateUtc(
        DateTime.makeUnsafe("1969-12-31T23:59:58.123Z")
      ),
      variants: [
        {
          id: "json",
          value: {
            second: [null, true, 0.1, 1e21, -7],
            first: { text: 'ü 🚩 "quoted" \\ \u0000 \uD800', empty: {} },
          },
        },
        { id: "null", value: null },
      ],
    } satisfies Partial<Tables["flags"]["$inferInsert"]>;

    yield* update(tables.flags).set(written).where(eq(tables.flags.id, flag));

    const [read] = yield* select({
      clientSide: tables.flags.clientSide,
      createdAt: tables.flags.createdAt,
      variants: tables.flags.variants,
    })
      .from(tables.flags)
      .where(eq(tables.flags.id, flag));

    assert.ok(read);

    assert.deepEqual(read, written);

    const readJson = yield* toJson(read.variants);
    const writtenJson = yield* toJson(written.variants);

    assert.equal(readJson, writtenJson);
  }),

  "stored JSON that breaks the contract is a defect": Effect.gen(function* () {
    const { select, tables, update } = yield* Database;
    const { flag } = yield* createFlag;
    const ofFlag = eq(tables.flagRevisions.flagId, flag);

    yield* update(tables.flagRevisions)
      .set({ config: sql`'{"on":"yes"}'` })
      .where(ofFlag);

    const exit = yield* select()
      .from(tables.flagRevisions)
      .where(ofFlag)
      .pipe(Effect.exit);

    assert.ok(Exit.isFailure(exit));

    assert.ok(Cause.hasDies(exit.cause));
  }),

  "JSON that breaks the contract is not stored": Effect.gen(function* () {
    const { select, tables, transaction, update } = yield* Database;
    const { flag } = yield* createFlag;
    const ofFlag = eq(tables.flagRevisions.flagId, flag);
    const variant = { id: "on", value: true };
    const rule = { conditions: [], id: "rule", serve: config.fallthrough };

    const twoRules = Effect.suspend(() =>
      update(tables.flagRevisions)
        .set({ config: { ...config, rules: [rule, rule] } })
        .where(ofFlag)
    );

    const twoVariants = Effect.suspend(() =>
      update(tables.flags)
        .set({ variants: [variant, variant] })
        .where(eq(tables.flags.id, flag))
    );

    yield* Effect.forEach(
      [twoRules, twoVariants],
      Effect.fnUntraced(function* (write) {
        const exit = yield* transaction(write).pipe(Effect.exit);

        assert.ok(Exit.isFailure(exit));

        assert.ok(Cause.hasDies(exit.cause));
      }),
      { concurrency: 1, discard: true }
    );

    const [read] = yield* select().from(tables.flagRevisions).where(ofFlag);

    assert.deepEqual(read?.config, config);
  }),
};
