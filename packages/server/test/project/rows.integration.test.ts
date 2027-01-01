import { assert, expect } from "@effect/vitest";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Projects } from "@louver/server/projects";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Layer from "effect/Layer";

import { onEachDatabase, onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  details,
  editFlag,
  named,
  outcomeOf,
  serveFirst,
  serving,
  testers,
  withMembers,
} from "#test/setup/shop.ts";
import {
  holdTransactionsOpen,
  recordSteps,
  shortTurns,
  step,
} from "#test/setup/trace.ts";

const [on, beta, off] = checkout.variants;

const versionsOf = Effect.fnUntraced(function* (
  ...projects: readonly Effect.Success<typeof createShop>[]
) {
  const environments = yield* Environments;

  const lists = yield* Effect.forEach(
    projects,
    ({ projectId }) => environments.list(projectId),
    { concurrency: 1 }
  );

  return Arr.map(lists.flat(), ({ version }) => version);
});

onEachDatabase(Services, (it) => {
  it.effect("a write raises the version of what it changes, by one", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const flags = yield* Flags;
      const projects = yield* Projects;
      const segments = yield* Segments;
      const shop = yield* createShop;
      const other = yield* createShop;
      const { flag, inProduction, inStaging, projectId } = shop;
      const ref = { flagId: flag.id, projectId };
      const name = NameSchema.make("New");
      const blue = { ...beta, value: "blue" };

      const raisedBy = Effect.fnUntraced(function* <A, E, R>(
        write: Effect.Effect<A, E, R>
      ) {
        const before = yield* versionsOf(shop, other);

        yield* write;

        const after = yield* versionsOf(shop, other);

        return Arr.map(
          after,
          (version, index) => version - (before[index] ?? 0)
        );
      });

      const save = serveFirst(inProduction, "on");

      const { id: segmentId } = yield* segments.create({
        ...testers,
        projectId,
      });

      const segment = { projectId, segmentId };

      const saveMembers = segments.saveConfig({
        ...segment,
        config: withMembers("ada"),
        environmentId: inProduction.environmentId,
        expectedRevision: 0,
      });

      const nothing = [0, 0, 0, 0];
      const production = [1, 0, 0, 0];
      const project = [1, 1, 0, 0];

      const raised = yield* Effect.all(
        [
          raisedBy(save),
          raisedBy(editFlag(ref, { clientSide: true })),
          raisedBy(editFlag(ref, { variants: [on, off, blue] })),
          raisedBy(
            editFlag(ref, { defaultVariants: { off: "off", on: "beta" } })
          ),
          raisedBy(
            editFlag(ref, {
              clientSide: true,
              description: DescriptionSchema.make("New"),
              maintainerId: UserIdSchema.make("ada"),
              tags: ["new"],
              variants: [on, off, { ...blue }],
              name,
            })
          ),
          raisedBy(environments.rename({ ...inStaging, name })),
          raisedBy(projects.rename({ name, projectId })),
          raisedBy(
            flags.create({ ...checkout, ...named("search"), projectId })
          ),
          raisedBy(flags.delete(ref)),
          raisedBy(
            segments.create({ ...testers, ...named("staff"), projectId })
          ),
          raisedBy(
            segments.update({
              ...segment,
              ...testers,
              name,
              expectedRevision: 1,
            })
          ),
          raisedBy(saveMembers),
          raisedBy(segments.delete(segment)),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(raised, [
        production,
        project,
        project,
        project,
        nothing,
        nothing,
        nothing,
        project,
        project,
        project,
        nothing,
        production,
        project,
      ]);
    })
  );
});

const SlowServices = Services.pipe(
  Layer.provide(holdTransactionsOpen),
  Layer.provideMerge(shortTurns)
);

onSqlite(SlowServices, (it) => {
  it.effect("concurrent writes on one flag follow the model", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const shop = yield* createShop;
      const { flag, inProduction, projectId } = shop;
      const ref = { flagId: flag.id, projectId };
      const [firstVersion = 0] = yield* versionsOf(shop);

      const observe = Effect.gen(function* () {
        const { config, revision } = yield* flags.getConfig(inProduction);
        const { revision: edits, variants } = yield* flags.get(ref);
        const history = yield* flags.history(inProduction);
        const [version = 0] = yield* versionsOf(shop);

        return {
          flag: {
            has_beta: Arr.some(variants, ({ id }) => id === "beta"),
            serves_beta: Equal.equals(config, serving("beta")),
            edits,
            revision,
          },
          history: history.length,
          version: version - firstVersion,
        };
      });

      const { strictly, together, trace } = yield* recordSteps(observe);

      const save = (admin: string, expectedRevision: number, isBeta: boolean) =>
        step(
          "save",
          [admin, expectedRevision, isBeta],
          outcomeOf(
            flags.saveConfig({
              ...inProduction,
              config: serving(isBeta ? "beta" : "on"),
              expectedRevision,
            })
          )
        );

      const edit = (admin: string, expectedRevision: number, isBeta: boolean) =>
        step(
          "edit",
          [admin, expectedRevision, isBeta],
          outcomeOf(
            flags.update({
              ...details,
              ...ref,
              variants: isBeta ? [on, beta, off] : [on, off],
              expectedRevision,
            })
          )
        );

      yield* together(edit("ann", 1, false));

      yield* together(save("ann", 0, true));

      yield* together(save("ann", 1, true));

      yield* together(edit("ann", 2, true), edit("bob", 2, false));

      yield* together(edit("ann", 3, true));

      yield* together(save("ann", 0, true), save("bob", 0, false));

      yield* together(save("ann", 1, true));

      yield* together(edit("bob", 4, false));

      yield* together(save("ann", 2, false));

      yield* together(save("ann", 3, true), edit("bob", 4, false));

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/flag-writes.spock", {
          ...strictly,
          model: "locked",
          requireActions: ["save", "edit"],
        })
      );
    })
  );
});
