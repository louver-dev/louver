import { assert, expect } from "@effect/vitest";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { Overtaking, overtake } from "@louver/db/test-overtake";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  createShop,
  createTesters,
  newId,
  outcomeOf,
  serving,
  servingSegment,
  testers,
} from "#test/setup/shop.ts";
import {
  holdTransactionsOpen,
  recordSteps,
  shortTurns,
  step,
} from "#test/setup/trace.ts";

const newSegmentId = Effect.map(newId, (id) => SegmentIdSchema.make(id));

const SlowServices = Services.pipe(
  Layer.provide(holdTransactionsOpen),
  Layer.provideMerge(shortTurns)
);

onSqlite(SlowServices, (it) => {
  it.effect("concurrent writes on one segment follow the model", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { inProduction, projectId } = yield* createShop;

      const observe = Effect.gen(function* () {
        const known = yield* segments.list(projectId);
        const { config } = yield* flags.getConfig(inProduction);

        return {
          project: {
            has_segment: known.length > 0,
            uses_segment: config.rules.length > 0,
          },
        };
      });

      const { strictly, together, trace } = yield* recordSteps(observe);

      const create = (admin: string) =>
        step(
          "create",
          [admin],
          outcomeOf(segments.create({ ...testers, projectId }))
        );

      const remove = (admin: string) =>
        step(
          "delete",
          [admin],
          Effect.gen(function* () {
            const [segment] = yield* Effect.orDie(segments.list(projectId));

            const unknownId = yield* newSegmentId;
            const segmentId = segment?.id ?? unknownId;

            return yield* outcomeOf(segments.delete({ projectId, segmentId }));
          })
        );

      const save = (admin: string, isUsing: boolean) =>
        step(
          "save",
          [admin, isUsing],
          flags.getConfig(inProduction).pipe(
            Effect.flatMap(({ revision }) =>
              flags.saveConfig({
                ...inProduction,
                config: isUsing ? servingSegment("testers") : serving("on"),
                expectedRevision: revision,
              })
            ),
            outcomeOf
          )
        );

      yield* together(save("ann", true));

      yield* together(remove("ann"));

      yield* together(create("ann"), create("bob"));

      yield* together(save("ann", true), remove("bob"));

      yield* together(create("ann"));

      yield* together(remove("ann"), save("bob", true));

      yield* together(create("ann"));

      yield* together(save("ann", true));

      yield* together(remove("ann"));

      yield* together(save("ann", false));

      yield* together(remove("ann"));

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/segment-use.spock", {
          ...strictly,
          model: "locked",
          requireActions: ["create", "delete", "save"],
        })
      );
    })
  );
});

onSqlite(Services.pipe(Layer.provideMerge(Overtaking)), (it) => {
  it.effect("a segment that a flag begins to use meanwhile stays", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const segments = yield* Segments;
      const { inProduction, projectId, segment } = yield* createTesters;

      const outcomes = yield* overtake({
        before: "transaction",
        first: outcomeOf(segments.delete({ projectId, segmentId: segment.id })),
        second: outcomeOf(
          flags.saveConfig({
            ...inProduction,
            config: servingSegment("testers"),
            expectedRevision: 0,
          })
        ),
      });

      const left = yield* segments.list(projectId);

      assert.deepStrictEqual(outcomes, ["SegmentInUse", "Success"]);

      assert.strictEqual(left.length, 1);
    })
  );
});
