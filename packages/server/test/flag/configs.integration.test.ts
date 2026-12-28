import { assert } from "@effect/vitest";
import { InvalidConfig } from "@louver/contracts/invalid-input";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { Actor } from "@louver/server/actor";
import { Flags } from "@louver/server/flags";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Str from "effect/String";

import { onEachDatabase } from "../setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  editFlag,
  named,
  serving,
} from "../setup/shop.ts";

const [on, beta, off] = checkout.variants;

const unconfigured = (isOn: string, isOff: string) => ({
  config: { ...serving(isOn), offVariant: isOff, on: false },
  revision: 0,
});

onEachDatabase(Services, (it) => {
  it.effect(
    "a flag without a config is off and serves its default variants",
    () =>
      Effect.gen(function* () {
        const flags = yield* Flags;
        const { flag, inProduction, projectId } = yield* createShop;
        const ref = { flagId: flag.id, projectId };

        const unsaved = yield* flags.getConfig(inProduction);

        assert.deepStrictEqual(unsaved, unconfigured("on", "off"));

        const emptyHistory = yield* flags.history(inProduction);

        assert.deepStrictEqual(emptyHistory, []);

        yield* editFlag(ref, {
          variants: [{ id: "gamma", value: 3 }, off, on, beta],
        });

        const withMoreVariants = yield* flags.getConfig(inProduction);

        assert.deepStrictEqual(withMoreVariants, unconfigured("on", "off"));

        yield* editFlag(ref, {
          defaultVariants: { off: "beta", on: "beta" },
          variants: [beta],
        });

        const withOneVariant = yield* flags.getConfig(inProduction);

        assert.deepStrictEqual(withOneVariant, unconfigured("beta", "beta"));
      })
  );

  it.effect("a config belongs to one flag and one environment", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction, inStaging, projectId } = yield* createShop;

      const search = yield* flags.create({
        ...checkout,
        ...named("search"),
        projectId,
      });

      const save = (flagId: typeof search.id, variant: string) =>
        flags.saveConfig({
          ...inProduction,
          config: serving(variant),
          expectedRevision: 0,
          flagId,
        });

      const saved = yield* save(inProduction.flagId, "beta");

      yield* save(search.id, "on");

      const history = yield* flags.history(inProduction);

      assert.deepStrictEqual(saved, { config: serving("beta"), revision: 1 });

      const current = yield* flags.getConfig(inProduction);

      assert.deepStrictEqual(current, saved);

      assert.deepStrictEqual(
        Arr.map(history, ({ config, revision }) => ({ config, revision })),
        [saved]
      );

      const untouched = yield* flags.getConfig(inStaging);

      assert.deepStrictEqual(untouched, unconfigured("on", "off"));
    })
  );

  it.effect("the history shows who saved what, newest first and in pages", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction, inStaging } = yield* createShop;

      const save = (ref: typeof inProduction, expectedRevision: number) =>
        flags.saveConfig({
          ...ref,
          config: serving(expectedRevision % 2 === 0 ? "beta" : "on"),
          expectedRevision,
        });

      const startedAt = yield* DateTime.nowAsDate;

      yield* save(inStaging, 0);

      yield* save(inProduction, 0);

      yield* Effect.forEach(
        Arr.range(1, 21),
        (expected) => save(inProduction, expected),
        { concurrency: 1 }
      ).pipe(Effect.provideService(Actor, "ann"));

      const first = yield* flags.history(inProduction);
      const second = yield* flags.history({ ...inProduction, before: 3 });

      assert.deepStrictEqual(
        Arr.map([...first, ...second], ({ revision }) => revision),
        Arr.reverse(Arr.range(1, 22))
      );

      assert.lengthOf(first, 20);

      assert.isTrue(
        Arr.every(
          [...first, ...second],
          ({ createdAt }) => createdAt >= startedAt
        )
      );

      assert.deepStrictEqual(
        Arr.map(second, ({ actorId, config }) => ({ actorId, config })),
        [
          { actorId: "ann", config: serving("on") },
          { actorId: null, config: serving("beta") },
        ]
      );
    })
  );

  it.effect("large revisions come in shorter pages", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction } = yield* createShop;

      const keys = Arr.makeBy(
        50_000,
        (index) => `${index}-${Str.repeat("x", 30)}`
      );

      const large = {
        ...serving("on"),
        targets: [{ keys, kind: "user", variant: "beta" }],
      };

      yield* Effect.forEach(
        Arr.makeBy(3, (index) => index),
        (expectedRevision) =>
          flags.saveConfig({
            ...inProduction,
            config: large,
            expectedRevision,
          }),
        { concurrency: 1 }
      );

      const history = yield* flags.history(inProduction);

      assert.deepStrictEqual(
        Arr.map(history, ({ revision }) => revision),
        [3, 2]
      );
    })
  );

  it.effect("an invalid config is rejected with all its places", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction } = yield* createShop;

      const config = {
        ...serving("gone"),
        rules: [
          {
            conditions: [{ negate: false, segment: "staff", type: "segment" }],
            id: "staff",
            serve: { type: "variant", variant: "on" },
          },
        ],
      } satisfies FlagConfig;

      const error = yield* flags
        .saveConfig({ ...inProduction, config, expectedRevision: 0 })
        .pipe(Effect.flip);

      assert.deepStrictEqual(
        error,
        new InvalidConfig({
          issues: [
            {
              message: 'variant "gone" does not exist',
              path: ["fallthrough", "variant"],
            },
            {
              message: 'segment "staff" does not exist',
              path: ["rules", 0, "conditions", 0, "segment"],
            },
          ],
        })
      );

      assert.strictEqual((yield* flags.getConfig(inProduction)).revision, 0);
    })
  );
});
