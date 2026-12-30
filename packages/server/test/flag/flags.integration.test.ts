import { assert } from "@effect/vitest";
import { RevisionConflict } from "@louver/contracts/flag/config";
import { ProjectIdSchema } from "@louver/contracts/id";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import { UserIdSchema } from "@louver/contracts/user/user";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { Flags } from "@louver/server/flags";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import { onEachDatabase } from "#test/setup/databases.ts";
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
} from "#test/setup/shop.ts";

const [on, , off] = checkout.variants;

onEachDatabase(Services, (it) => {
  it.effect("creates, updates and deletes one flag of a project", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, projectId } = yield* createShop;
      const ref = { flagId: flag.id, projectId };

      const search = yield* flags.create({
        ...checkout,
        ...named("search"),
        projectId,
      });

      const duplicate = yield* outcomeOf(
        flags.create({ ...checkout, projectId })
      );

      assert.strictEqual(duplicate, "KeyTaken");

      const bothFlags = yield* flags.list(projectId);

      assert.deepStrictEqual(bothFlags, [flag, search]);

      const changes = {
        clientSide: true,
        description: DescriptionSchema.make(""),
        maintainerId: UserIdSchema.make("ada"),
        name: NameSchema.make("New checkout"),
        tags: ["payment", "checkout"],
        variants: [off, on],
      } as const;

      const changed = yield* editFlag(ref, changes);

      assert.deepStrictEqual(changed, { ...flag, ...changes, revision: 2 });

      const stored = yield* flags.get(ref);

      assert.deepStrictEqual(stored, changed);

      yield* flags.delete(ref);

      const afterDeletion = yield* flags.list(projectId);

      assert.deepStrictEqual(afterDeletion, [search]);
    })
  );

  it.effect("a flag and an environment of different projects never meet", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction } = yield* createShop;
      const other = yield* createShop;

      const otherFlag = { ...inProduction, flagId: other.flag.id };

      const otherEnvironment = {
        ...inProduction,
        environmentId: other.inProduction.environmentId,
      };

      const save = { config: serving("beta"), expectedRevision: 0 };

      const useConfig = (ref: typeof inProduction) => [
        outcomeOf(flags.getConfig(ref)),
        outcomeOf(flags.history(ref)),
        outcomeOf(flags.evaluate({ ...ref, context: {} })),
        outcomeOf(flags.saveConfig({ ...ref, ...save })),
      ];

      const withOtherFlag = yield* Effect.all(
        [
          outcomeOf(flags.get(otherFlag)),
          outcomeOf(
            flags.update({ ...details, ...otherFlag, expectedRevision: 1 })
          ),
          outcomeOf(flags.delete(otherFlag)),
          ...useConfig(otherFlag),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(
        withOtherFlag,
        Arr.makeBy(7, () => "FlagNotFound")
      );

      const withOtherEnvironment = yield* Effect.all(
        useConfig(otherEnvironment),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(
        withOtherEnvironment,
        Arr.makeBy(4, () => "EnvironmentNotFound")
      );

      const otherAfterwards = yield* flags.get({
        flagId: other.flag.id,
        projectId: other.projectId,
      });

      assert.deepStrictEqual(otherAfterwards, other.flag);
    })
  );

  it.effect("a missing project is not found", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { inProduction } = yield* createShop;

      const projectId = yield* Effect.map(newId, (id) =>
        ProjectIdSchema.make(id)
      );

      const outcomes = yield* Effect.all(
        [
          outcomeOf(flags.list(projectId)),
          outcomeOf(flags.create({ ...checkout, projectId })),
          outcomeOf(flags.getConfig({ ...inProduction, projectId })),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(outcomes, [
        "ProjectNotFound",
        "ProjectNotFound",
        "ProjectNotFound",
      ]);
    })
  );

  it.effect("a conflict names the current revision", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, inProduction, projectId } = yield* createShop;

      const config = { ...inProduction, config: serving("on") };
      const edit = { ...details, flagId: flag.id, projectId };

      const conflicts = yield* Effect.all(
        [
          Effect.flip(flags.saveConfig({ ...config, expectedRevision: 1 })),
          Effect.flip(flags.update({ ...edit, expectedRevision: 2 })),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(conflicts, [
        new RevisionConflict({ currentRevision: 0 }),
        new RevisionConflict({ currentRevision: 1 }),
      ]);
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

      const stored = yield* flags.list(projectId);

      assert.deepStrictEqual(stored, [flag]);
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

      const afterRefusal = yield* flags.get({ flagId: flag.id, projectId });

      assert.deepStrictEqual(afterRefusal, flag);

      yield* save(inStaging, 1, serving("on"));

      const { variants } = yield* removeBeta;

      assert.deepStrictEqual(variants, [on, off]);
    })
  );
});
