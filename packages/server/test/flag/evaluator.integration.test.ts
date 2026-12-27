import { assert } from "@effect/vitest";
import type { EnvironmentRefSchema } from "@louver/contracts/project/environment";
import {
  ContextSchema,
  validRuleset,
} from "@louver/contracts/test-arbitraries";
import { evaluate } from "@louver/core/evaluate";
import type { Flag, FlagConfig } from "@louver/core/ruleset/flag";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type { Segment } from "@louver/core/ruleset/segment";
import { Database } from "@louver/db/database";
import { Flags } from "@louver/server/flags";
import { Rulesets } from "@louver/server/rulesets";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Fiber from "effect/Fiber";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Struct from "effect/Struct";

import { onEachDatabase, onPostgres, onSqlite } from "../setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  named,
  outcomeOf,
  servingSegment,
  testers,
  withMembers,
} from "../setup/shop.ts";

const [on, beta, off] = checkout.variants;

const config = {
  ...servingSegment("testers"),
  fallthrough: {
    kind: "device",
    split: [{ variant: "on", weight: 100_000 }],
    type: "rollout",
  },
  targets: [{ keys: ["bob"], kind: "user", variant: "off" }],
} satisfies FlagConfig;

const saveSegment = Effect.fnUntraced(function* (
  {
    environmentId,
    projectId,
    segmentKey,
  }: typeof EnvironmentRefSchema.Type & { readonly segmentKey: string },
  segment: Segment
) {
  const segments = yield* Segments;

  const { id: segmentId } = yield* segments.create({
    ...testers,
    ...named(segmentKey),
    projectId,
  });

  const ref = { environmentId, projectId, segmentId };

  yield* segments.saveConfig({ ...ref, config: segment, expectedRevision: 0 });

  const saved = yield* segments.getConfig(ref);

  return saved.config;
});

type AnyFlag = Flag & {
  readonly variants: Arr.NonEmptyReadonlyArray<Flag["variants"][number]>;
};

const anyConfig = {
  contexts: Schema.Array(ContextSchema).check(
    Schema.isMinLength(9),
    Schema.isMaxLength(9)
  ),
  ruleset: validRuleset,
};

const keepsConfig =
  "keeps any valid config as it is, and answers like an SDK that has it";

const saveAndEvaluate = Effect.fnUntraced(function* ({
  contexts,
  ruleset,
}: {
  readonly contexts: readonly (typeof ContextSchema.Type)[];
  readonly ruleset: Ruleset & {
    readonly flags: { readonly checkout: AnyFlag };
  };
}) {
  const flags = yield* Flags;
  const rulesets = yield* Rulesets;
  const { inProduction, projectId } = yield* createShop;
  const { environmentId } = inProduction;
  const { variants, ...flag } = ruleset.flags.checkout;

  const { id: flagId, key } = yield* flags.create({
    ...checkout,
    ...named("any"),
    defaultVariants: { off: flag.offVariant, on: flag.offVariant },
    projectId,
    variants,
  });

  const savedSegments = yield* Effect.forEach(
    Record.toEntries(ruleset.segments),
    ([segmentKey, segment]) =>
      saveSegment({ environmentId, projectId, segmentKey }, segment),
    { concurrency: 1 }
  );

  assert.isTrue(Equal.equals(savedSegments, Record.values(ruleset.segments)));

  const ref = { environmentId, flagId, projectId };

  const wanted = {
    ...Struct.omit(flag, ["clientSide", "salt"]),
    on: true,
  };

  yield* flags.saveConfig({
    ...ref,
    config: wanted,
    expectedRevision: 0,
  });

  const saved = yield* flags.getConfig(ref);

  assert.isTrue(Equal.equals(saved.config, wanted));

  const rules = yield* rulesets
    .changes(environmentId)
    .pipe(Stream.runHead, Effect.flatMap(Effect.fromOption));

  const answers = yield* Effect.forEach(
    contexts,
    (context) => flags.evaluate({ ...ref, context }),
    { concurrency: "unbounded" }
  );

  assert.deepStrictEqual(
    Arr.map(contexts, (context) => evaluate(rules, key, context)),
    answers
  );
});

onSqlite(Services, (it) => {
  it.effect.prop(keepsConfig, anyConfig, saveAndEvaluate, {
    arbitrary: { runs: 100 },
  });
});

onPostgres(Services, (it) => {
  it.effect.prop(keepsConfig, anyConfig, saveAndEvaluate, {
    arbitrary: { runs: 5 },
  });
});

onEachDatabase(Services, (it) => {
  it.effect("names the variant that a user gets, and why", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { inProduction, inStaging, projectId } = yield* createShop;

      const { id: segmentId } = yield* segments.create({
        ...testers,
        projectId,
      });

      yield* segments.saveConfig({
        config: withMembers("ada"),
        environmentId: inProduction.environmentId,
        expectedRevision: 0,
        projectId,
        segmentId,
      });

      const explain = (
        key: string,
        more: Parameters<(typeof flags)["evaluate"]>[0]["context"] = {}
      ) =>
        flags.evaluate({
          ...inProduction,
          context: { user: { key }, ...more },
        });

      const whileOff = yield* explain("ada");

      yield* flags.saveConfig({ ...inProduction, config, expectedRevision: 0 });

      yield* flags.saveConfig({ ...inStaging, config, expectedRevision: 0 });

      const answers = yield* Effect.all(
        [
          explain("ada"),
          explain("bob"),
          explain("eve", { device: { key: "phone" } }),
          explain("eve"),
          flags.evaluate({ ...inStaging, context: { user: { key: "ada" } } }),
        ],
        { concurrency: 1 }
      );

      const served = (
        { id: variant, value }: (typeof checkout.variants)[number],
        reason: (typeof whileOff)["reason"]
      ) => ({ type: "served" as const, reason, value, variant });

      const missing = served(off, { kind: "device", type: "missingContext" });

      assert.deepStrictEqual(whileOff, served(off, { type: "off" }));

      assert.deepStrictEqual(answers, [
        served(beta, { rollout: false, rule: "members", type: "rule" }),
        served(off, { kind: "user", type: "target" }),
        served(on, { rollout: true, type: "fallthrough" }),
        missing,
        missing,
      ]);
    })
  );

  it.effect("a flag of another project is not found", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction } = yield* createShop;
      const other = yield* createShop;
      const { environmentId } = other.inProduction;

      const outcomes = yield* Effect.all(
        [
          outcomeOf(
            flags.evaluate({
              ...inProduction,
              context: {},
              flagId: other.flag.id,
            })
          ),
          outcomeOf(
            flags.evaluate({ ...inProduction, context: {}, environmentId })
          ),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(outcomes, ["FlagNotFound", "EnvironmentNotFound"]);
    })
  );
});

onSqlite(Services, (it) => {
  it.effect("a new flag with the same key never answers for the old one", () =>
    Effect.gen(function* () {
      const { transaction } = yield* Database;
      const flags = yield* Flags;
      const { flag, inProduction, projectId } = yield* createShop;
      const isHeld = yield* Deferred.make();
      const isReleased = yield* Deferred.make();

      const holder = yield* transaction(
        Effect.andThen(
          Deferred.succeed(isHeld, undefined),
          Deferred.await(isReleased)
        )
      ).pipe(Effect.forkChild);

      yield* Deferred.await(isHeld);

      const evaluation = yield* flags
        .evaluate({ ...inProduction, context: {} })
        .pipe(Effect.forkChild({ startImmediately: true }));

      const replacement = yield* transaction(
        Effect.andThen(
          flags.delete({ flagId: flag.id, projectId }),
          flags.create({
            ...checkout,
            projectId,
            variants: [on, { id: "off", value: "new" }],
          })
        )
      ).pipe(Effect.forkChild({ startImmediately: true }));

      yield* Deferred.succeed(isReleased, undefined);

      yield* Fiber.joinAll([holder, replacement]);

      const { value } = yield* Fiber.join(evaluation);

      assert.strictEqual(value, off.value);
    })
  );
});
