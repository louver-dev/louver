import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Segment } from "@louver/core/ruleset/segment";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Flags } from "@louver/server/flags";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";

import { ContextKeys } from "#server/context-key/context-keys.ts";
import type { createShop, createTesters } from "#test/setup/shop.ts";
import { serving } from "#test/setup/shop.ts";

/** The key that the tests delete. */
export const ada = "ada@example.com";
export const unwanted = { attributes: "all", key: ada, kind: "user" } as const;

export const isOneOf = (attribute: string, ...values: readonly string[]) =>
  ({
    attribute,
    kind: "user",
    negate: false,
    test: { operator: "in", values },
    type: "attribute",
  }) as const;

/** A rule that serves the variant "beta". */
export const servingBeta = (
  id: string,
  ...conditions: FlagConfig["rules"][number]["conditions"]
) => ({
  conditions,
  id,
  serve: { type: "variant", variant: "beta" } as const,
});

export const withAda = {
  ...serving("on"),
  rules: [
    servingBeta("ada", isOneOf("email", ada)),
    servingBeta(
      "both",
      isOneOf("email", ada, "grace"),
      isOneOf("country", "DE")
    ),
  ],
  targets: [{ keys: [ada, "grace"], kind: "user", variant: "beta" }],
} satisfies FlagConfig;

/** What is left of `withAda` without the key. */
export const withoutAda = {
  ...withAda,
  rules: [
    servingBeta("both", isOneOf("email", "grace"), isOneOf("country", "DE")),
  ],
  targets: [{ keys: ["grace"], kind: "user", variant: "beta" }],
} satisfies FlagConfig;

/** More versions than the first transaction of a deletion changes, if they are older ones. */
export const moreThanOneStep = Arr.replicate(withAda, 2001);

export const onlyAda = {
  excluded: [],
  included: [{ keys: [ada], kind: "user" }],
  rules: [],
} satisfies Segment;

/** Saves one configuration after the other as "ann". */
export const saveAll = Effect.fnUntraced(function* (
  ref: Effect.Success<typeof createShop>["inProduction"],
  configs: readonly FlagConfig[]
) {
  const flags = yield* Flags;

  yield* Effect.forEach(
    configs,
    (config, expectedRevision) =>
      flags.saveConfig({ ...ref, config, expectedRevision }),
    { concurrency: 1, discard: true }
  ).pipe(Effect.provideService(Actor, "ann"));
});

const mostParametersInDurableObject = 100;
const parametersPerRow = 5;
const rowsPerInsert = mostParametersInDurableObject / parametersPerRow;

const storeOlder = Effect.fnUntraced(function* <Config, Row, E, R>(
  configs: readonly Config[],
  rowOf: (version: {
    readonly config: Config;
    readonly createdAt: Date;
    readonly revision: number;
  }) => Row,
  insert: (rows: Row[]) => Effect.Effect<unknown, E, R>
) {
  const createdAt = yield* DateTime.nowAsDate;

  const rows = Arr.map(configs, (config, index) =>
    rowOf({ config, createdAt, revision: index + 1 - configs.length })
  );

  yield* Effect.forEach(Arr.chunksOf(rows, rowsPerInsert), insert, {
    concurrency: 1,
    discard: true,
  });
});

/** Stores versions of a flag that nobody uses, older than all versions that a test saves. */
export const addOlder = Effect.fnUntraced(function* (
  { environmentId, flagId }: Parameters<typeof saveAll>[0],
  configs: readonly FlagConfig[]
) {
  const db = yield* Database;

  yield* storeOlder(
    configs,
    (version) => ({ ...version, environmentId, flagId }),
    (rows) => db.insert(db.tables.flagRevisions).values(rows)
  );
});

/** Stores versions of a segment that nobody uses, older than all versions that a test saves. */
export const addOlderMembers = Effect.fnUntraced(function* (
  {
    environmentId,
    segmentId,
  }: Effect.Success<typeof createTesters>["segmentInProduction"],
  configs: readonly Segment[]
) {
  const db = yield* Database;

  yield* storeOlder(
    configs,
    (version) => ({ ...version, environmentId, segmentId }),
    (rows) => db.insert(db.tables.segmentRevisions).values(rows)
  );
});

/** Searches for the key, and deletes what the search found. */
export const deleteAda = Effect.gen(function* () {
  const contextKeys = yield* ContextKeys;
  const { state } = yield* contextKeys.search(unwanted);

  return yield* contextKeys.delete({ ...unwanted, state });
});

/** Makes a `CallerSession` that does something at the start of the second transaction of a deletion, before it changes anything. */
export const inSecondStep = <E, R>(happens: Effect.Effect<void, E, R>) =>
  Effect.all([Ref.make(0), Effect.context<R>()], { concurrency: 1 }).pipe(
    Effect.map(([steps, context]) =>
      Ref.updateAndGet(steps, Num.increment).pipe(
        Effect.flatMap((step) => (step === 2 ? happens : Effect.void)),
        Effect.provideContext(context)
      )
    )
  );
