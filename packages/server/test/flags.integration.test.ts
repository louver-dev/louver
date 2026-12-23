import { assert } from "@effect/vitest";
import { EnvironmentIdSchema, ProjectIdSchema } from "@louver/contracts/id";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import type { FlagConfig } from "@louver/core/flag";
import { Actor } from "@louver/server/actor";
import { Flags } from "@louver/server/flags";
import * as EffectArray from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { onEachDatabase } from "./setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  details,
  editFlag,
  named,
  newId,
  outcomeOf,
  serving,
} from "./setup/shop.ts";

const [on, beta, off] = checkout.variants;

const unconfigured = (isOn: string, isOff: string) => ({
  config: { ...serving(isOn), offVariant: isOff, on: false },
  revision: 0,
});

onEachDatabase(Services, (it) => {
  it.effect("creates, updates and deletes a flag", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, projectId } = yield* createShop;
      const ref = { flagId: flag.id, projectId };

      assert.deepStrictEqual(yield* flags.get(ref), flag);

      const name = NameSchema.make("New checkout");
      const renamed = { ...flag, name, revision: 2 };
      yield* editFlag(ref, { name });

      assert.deepStrictEqual(yield* flags.list(projectId), [renamed]);

      const changes = {
        clientSide: true,
        description: DescriptionSchema.make(""),
        variants: [off, on],
      } as const;

      const changed = yield* editFlag(ref, changes);

      assert.deepStrictEqual(changed, { ...renamed, ...changes, revision: 3 });
      assert.deepStrictEqual(yield* flags.get(ref), changed);

      yield* flags.delete(ref);

      assert.deepStrictEqual(yield* flags.list(projectId), []);
    })
  );

  it.effect("a key belongs to one flag of a project", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { projectId } = yield* createShop;
      yield* createShop;

      assert.strictEqual(
        yield* outcomeOf(flags.create({ ...checkout, projectId })),
        "KeyTaken"
      );
    })
  );

  it.effect("a flag and an environment of different projects never meet", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, inProduction } = yield* createShop;
      const other = yield* createShop;

      const otherFlag = { ...inProduction, flagId: other.flag.id };

      const otherEnvironment = {
        ...inProduction,
        environmentId: other.inProduction.environmentId,
      };

      const otherProject = { ...inProduction, projectId: other.projectId };
      const save = { config: serving("beta"), expectedRevision: 0 };

      const useConfig = (ref: typeof inProduction) => [
        outcomeOf(flags.getConfig(ref)),
        outcomeOf(flags.history(ref)),
        outcomeOf(flags.saveConfig({ ...ref, ...save })),
      ];

      assert.deepStrictEqual(
        yield* Effect.all(
          [
            outcomeOf(flags.get(otherFlag)),
            outcomeOf(
              flags.update({ ...details, ...otherFlag, expectedRevision: 1 })
            ),
            outcomeOf(flags.delete(otherFlag)),
            ...useConfig(otherFlag),
            ...useConfig(otherProject),
          ],
          { concurrency: 1 }
        ),
        EffectArray.makeBy(9, () => "FlagNotFound")
      );
      assert.deepStrictEqual(
        yield* Effect.all(useConfig(otherEnvironment), { concurrency: 1 }),
        EffectArray.makeBy(3, () => "EnvironmentNotFound")
      );
      assert.deepStrictEqual(
        yield* flags.get({ flagId: other.flag.id, projectId: other.projectId }),
        other.flag
      );
      assert.strictEqual(flag.key, other.flag.key);
    })
  );

  it.effect("a missing project or environment is not found", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction } = yield* createShop;
      const projectId = ProjectIdSchema.make(yield* newId);
      const environmentId = EnvironmentIdSchema.make(yield* newId);

      assert.deepStrictEqual(
        yield* Effect.all(
          [
            outcomeOf(flags.list(projectId)),
            outcomeOf(flags.create({ ...checkout, projectId })),
            outcomeOf(flags.getConfig({ ...inProduction, projectId })),
            outcomeOf(flags.getConfig({ ...inProduction, environmentId })),
          ],
          { concurrency: 1 }
        ),
        [
          "ProjectNotFound",
          "ProjectNotFound",
          "ProjectNotFound",
          "EnvironmentNotFound",
        ]
      );
    })
  );

  it.effect(
    "a flag without a config is off and serves its default variants",
    () =>
      Effect.gen(function* () {
        const flags = yield* Flags;
        const { flag, inProduction, projectId } = yield* createShop;
        const ref = { flagId: flag.id, projectId };

        assert.deepStrictEqual(
          yield* flags.getConfig(inProduction),
          unconfigured("on", "off")
        );
        assert.deepStrictEqual(yield* flags.history(inProduction), []);

        yield* editFlag(ref, {
          variants: [{ id: "gamma", value: 3 }, off, on, beta],
        });

        assert.deepStrictEqual(
          yield* flags.getConfig(inProduction),
          unconfigured("on", "off")
        );

        yield* editFlag(ref, {
          defaultVariants: { off: "beta", on: "beta" },
          variants: [beta],
        });

        assert.deepStrictEqual(
          yield* flags.getConfig(inProduction),
          unconfigured("beta", "beta")
        );
      })
  );

  it.effect("an edit on another revision never wins", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, projectId } = yield* createShop;
      const ref = { flagId: flag.id, projectId };
      const { variants } = yield* editFlag(ref, { variants: [on, off] });

      const currentRevisions = yield* Effect.forEach(
        [1, 3],
        (expectedRevision) =>
          flags
            .update({ ...details, ...ref, expectedRevision })
            .pipe(
              Effect.catchTag("RevisionConflict", ({ currentRevision }) =>
                Effect.succeed(currentRevision)
              )
            ),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(currentRevisions, [2, 2]);
      assert.deepStrictEqual((yield* flags.get(ref)).variants, variants);
    })
  );

  it.effect("a default variant that does not exist is never stored", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, projectId } = yield* createShop;
      const defaultVariants = { off: "gone", on: "on" };
      const search = { ...checkout, ...named("search"), projectId };
      const ref = { flagId: flag.id, projectId };

      const errors = yield* Effect.all(
        [
          Effect.flip(flags.create({ ...search, defaultVariants })),
          Effect.flip(editFlag(ref, { defaultVariants })),
        ],
        { concurrency: 1 }
      );

      const issues = [
        {
          message: 'variant "gone" does not exist',
          path: ["defaultVariants", "off"],
        },
      ];

      assert.deepStrictEqual(errors, [
        new InvalidFlag({ issues }),
        new InvalidFlag({ issues }),
      ]);
      assert.deepStrictEqual(yield* flags.list(projectId), [flag]);
    })
  );

  it.effect("a save on another revision never wins", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction, inStaging } = yield* createShop;

      const save = (expectedRevision: number, variant: string) =>
        flags.saveConfig({
          ...inProduction,
          config: serving(variant),
          expectedRevision,
        });

      const first = { config: serving("beta"), revision: 1 };
      const second = { config: serving("on"), revision: 2 };

      assert.deepStrictEqual(yield* save(0, "beta"), first);
      assert.deepStrictEqual(yield* save(1, "on"), second);

      const currentRevisions = yield* Effect.forEach(
        [0, 1, 3],
        (expected) =>
          save(expected, "off").pipe(
            Effect.catchTag("RevisionConflict", ({ currentRevision }) =>
              Effect.succeed(currentRevision)
            )
          ),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(currentRevisions, [2, 2, 2]);
      assert.deepStrictEqual(yield* flags.getConfig(inProduction), second);
      assert.strictEqual((yield* flags.getConfig(inStaging)).revision, 0);
    })
  );

  it.effect("a write to one flag leaves the others of its project alone", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, inProduction, projectId } = yield* createShop;

      const search = yield* flags.create({
        ...checkout,
        ...named("search"),
        projectId,
      });

      const searchInProduction = { ...inProduction, flagId: search.id };

      const save = (ref: typeof inProduction, variant: string) =>
        flags.saveConfig({
          ...ref,
          config: serving(variant),
          expectedRevision: 0,
        });

      const saved = yield* save(inProduction, "beta");
      yield* save(searchInProduction, "on");

      assert.deepStrictEqual(yield* flags.getConfig(inProduction), saved);

      yield* editFlag(
        { flagId: search.id, projectId },
        { clientSide: true, name: NameSchema.make("Find") }
      );

      assert.deepStrictEqual(
        yield* flags.get({ flagId: flag.id, projectId }),
        flag
      );

      const history = yield* flags.history(inProduction);

      assert.deepStrictEqual(
        history.map(({ config, revision }) => ({ config, revision })),
        [saved]
      );

      yield* flags.delete({ flagId: search.id, projectId });

      assert.deepStrictEqual(yield* flags.list(projectId), [flag]);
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
        EffectArray.range(1, 21),
        (expected) => save(inProduction, expected),
        { concurrency: 1 }
      ).pipe(Effect.provideService(Actor, "ann"));

      const first = yield* flags.history(inProduction);
      const second = yield* flags.history({ ...inProduction, before: 3 });

      assert.deepStrictEqual(
        [...first, ...second].map(({ revision }) => revision),
        EffectArray.range(1, 22).toReversed()
      );
      assert.lengthOf(first, 20);
      assert.isTrue(
        [...first, ...second].every(({ createdAt }) => createdAt >= startedAt)
      );
      assert.deepStrictEqual(
        second.map(({ actorId, config }) => ({ actorId, config })),
        [
          { actorId: "ann", config: serving("on") },
          { actorId: null, config: serving("beta") },
        ]
      );
    })
  );

  it.effect("an invalid config is rejected with the places", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction } = yield* createShop;

      const config = {
        ...serving("on"),
        rules: [
          {
            conditions: [{ negate: false, segment: "staff", type: "segment" }],
            id: "staff",
            serve: { type: "variant", variant: "on" },
          },
        ],
      } satisfies FlagConfig;

      const issuesOf = (next: FlagConfig) =>
        flags
          .saveConfig({ ...inProduction, config: next, expectedRevision: 0 })
          .pipe(
            Effect.catchTag("InvalidConfig", ({ issues }) =>
              Effect.succeed(issues)
            )
          );

      assert.deepStrictEqual(yield* issuesOf(serving("gone")), [
        {
          message: 'variant "gone" does not exist',
          path: ["fallthrough", "variant"],
        },
      ]);
      assert.deepStrictEqual(yield* issuesOf(config), [
        {
          message: 'segment "staff" does not exist',
          path: ["rules", 0, "conditions", 0, "segment"],
        },
      ]);
      assert.strictEqual((yield* flags.getConfig(inProduction)).revision, 0);
    })
  );

  it.effect("a variant that a current config uses cannot be removed", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, inProduction, inStaging, projectId } = yield* createShop;

      const removeBeta = editFlag(
        { flagId: flag.id, projectId },
        { variants: [on, off] }
      );

      const save = (
        ref: typeof inProduction,
        expectedRevision: number,
        config: FlagConfig
      ) => flags.saveConfig({ ...ref, config, expectedRevision });

      yield* save(inProduction, 0, serving("on"));
      yield* save(inStaging, 0, { ...serving("on"), offVariant: "beta" });

      const uses = yield* removeBeta.pipe(
        Effect.catchTag("VariantInUse", (error) => Effect.succeed(error.uses))
      );

      assert.deepStrictEqual(uses, [
        { environmentId: inStaging.environmentId, variant: "beta" },
      ]);
      assert.deepStrictEqual(
        yield* flags.get({ flagId: flag.id, projectId }),
        flag
      );

      yield* save(inStaging, 1, serving("on"));
      const { variants } = yield* removeBeta;

      assert.deepStrictEqual(variants, [on, off]);
    })
  );
});
