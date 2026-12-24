import { assert } from "@effect/vitest";
import { EnvironmentIdSchema, ProjectIdSchema } from "@louver/contracts/id";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import type { FlagConfig } from "@louver/core/flag";
import { Flags } from "@louver/server/flags";
import * as EffectArray from "effect/Array";
import * as Effect from "effect/Effect";

import { onEachDatabase } from "../setup/databases.ts";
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
} from "../setup/shop.ts";

const [on, , off] = checkout.variants;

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
