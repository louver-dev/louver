import { assert } from "@effect/vitest";
import { NameSchema, DescriptionSchema } from "@louver/contracts/text";
import { Audit } from "@louver/server/audit";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Projects } from "@louver/server/projects";
import type { Schema } from "effect";
import { Effect, Equal, Layer, Order, Ref } from "effect";

import { onEachDatabase } from "./setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  details,
  editFlag,
  named,
  outcomeOf,
  serving,
} from "./setup/shop.ts";
import type { TraceLine } from "./setup/spock.ts";
import { checkTrace } from "./setup/spock.ts";

const [on, beta, off] = checkout.variants;

const holdTransactionsOpen = Layer.succeed(Audit, {
  record: () => Effect.sleep("50 millis"),
});

const versionsOf = Effect.fnUntraced(function* (
  ...projects: readonly Effect.Success<typeof createShop>[]
) {
  const environments = yield* Environments;

  const lists = yield* Effect.forEach(
    projects,
    ({ projectId }) => environments.list(projectId),
    { concurrency: 1 }
  );

  return lists.flat().map(({ version }) => version);
});

onEachDatabase(Services, (it) => {
  it.effect("a write raises the version of what it changes, by one", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const flags = yield* Flags;
      const projects = yield* Projects;
      const shop = yield* createShop;
      const other = yield* createShop;
      const { flag, inProduction, inStaging, projectId } = shop;
      const ref = { flagId: flag.id, projectId };
      const name = NameSchema.make("New");

      const raisedBy = Effect.fnUntraced(function* <A, E, R>(
        write: Effect.Effect<A, E, R>
      ) {
        const before = yield* versionsOf(shop, other);
        yield* write;
        const after = yield* versionsOf(shop, other);

        return after.map((version, index) => version - (before[index] ?? 0));
      });

      const save = (expectedRevision: number) =>
        flags.saveConfig({
          ...inProduction,
          config: serving("on"),
          expectedRevision,
        });

      const nothing = [0, 0, 0, 0];
      const production = [1, 0, 0, 0];
      const project = [1, 1, 0, 0];

      const raised = yield* Effect.all(
        [
          raisedBy(save(0)),
          raisedBy(save(1)),
          raisedBy(Effect.flip(save(1))),
          raisedBy(editFlag(ref, { clientSide: true })),
          raisedBy(editFlag(ref, { variants: [on, off, beta] })),
          raisedBy(
            editFlag(ref, { defaultVariants: { off: "off", on: "beta" } })
          ),
          raisedBy(
            editFlag(ref, {
              clientSide: true,
              description: DescriptionSchema.make("New"),
              variants: [on, off, { ...beta }],
              name,
            })
          ),
          raisedBy(
            editFlag(ref, { variants: [on, off, { ...beta, value: "blue" }] })
          ),
          raisedBy(environments.rename({ ...inStaging, name })),
          raisedBy(projects.rename({ name, projectId })),
          raisedBy(
            flags.create({ ...checkout, ...named("search"), projectId })
          ),
          raisedBy(flags.delete(ref)),
        ],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(raised, [
        production,
        production,
        nothing,
        project,
        project,
        project,
        nothing,
        project,
        nothing,
        nothing,
        project,
        project,
      ]);
    })
  );
});

interface Step {
  readonly action: string;
  readonly args: readonly Schema.Json[];
  readonly outcome: string;
}

const step = <A, E extends { readonly _tag: string }, R>(
  action: string,
  args: Step["args"],
  write: Effect.Effect<A, E, R>
) =>
  Effect.map(
    outcomeOf(write),
    (outcome) => ({ action, args, outcome }) satisfies Step
  );

const successFirst = Order.mapInput(
  Order.Boolean,
  ({ outcome }: Step) => outcome !== "Success"
);

onEachDatabase(Services.pipe(Layer.provide(holdTransactionsOpen)), (it) => {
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
            has_beta: variants.some(({ id }) => id === "beta"),
            serves_beta: Equal.equals(config, serving("beta")),
            edits,
            revision,
          },
          history: history.length,
          version: version - firstVersion,
        };
      });

      const start = { ...(yield* observe), outcome: "Success" };
      const lines = yield* Ref.make<readonly TraceLine[]>([{ state: start }]);

      const together = Effect.fnUntraced(function* (
        ...steps: readonly Effect.Effect<Step>[]
      ) {
        const done = yield* Effect.all(steps, { concurrency: "unbounded" });
        const state = yield* observe;

        const added = done
          .toSorted(successFirst)
          .map(({ action, args, outcome }) => ({
            state: { ...state, outcome },
            action,
            args,
          }));

        yield* Ref.update(lines, (earlier) => [...earlier, ...added]);
      });

      const save = (admin: string, expectedRevision: number, isBeta: boolean) =>
        step(
          "save",
          [admin, expectedRevision, isBeta],
          flags.saveConfig({
            ...inProduction,
            config: serving(isBeta ? "beta" : "on"),
            expectedRevision,
          })
        );

      const edit = (admin: string, expectedRevision: number, isBeta: boolean) =>
        step(
          "edit",
          [admin, expectedRevision, isBeta],
          flags.update({
            ...details,
            ...ref,
            variants: isBeta ? [on, beta, off] : [on, off],
            expectedRevision,
          })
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

      yield* checkTrace({
        actions: ["save", "edit"],
        fields: ["flag", "history", "outcome", "version"],
        lines: yield* Ref.get(lines),
        model: "locked",
        spec: "flag-writes",
      });
    })
  );
});
