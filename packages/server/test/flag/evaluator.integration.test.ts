import { assert } from "@effect/vitest";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { Database } from "@louver/db/database";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import { onEachDatabase, onSqlite } from "../setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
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

      assert.deepStrictEqual(
        yield* Effect.all(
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
        ),
        ["FlagNotFound", "EnvironmentNotFound"]
      );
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
