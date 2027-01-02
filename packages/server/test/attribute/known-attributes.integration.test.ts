import { assert } from "@effect/vitest";
import { Access } from "@louver/server/access";
import { Attributes } from "@louver/server/attributes";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { onSqlite } from "#test/setup/databases.ts";
import { Services, createShop, outcomeOf } from "#test/setup/shop.ts";
import { spyOnDatabase } from "#test/setup/spied-database.ts";

onSqlite(Attributes.layer.pipe(Layer.provideMerge(Services)), (it) => {
  it.effect("members of a project see what its apps say together", () =>
    Effect.gen(function* () {
      const { describe, list } = yield* Attributes;
      const { inProduction, inStaging, projectId } = yield* createShop;

      const other = yield* createShop;
      const before = yield* list({ projectId });

      yield* describe(inProduction.environmentId, {
        user: { plan: ["pro", "free"], seats: "number" },
      });

      yield* describe(inStaging.environmentId, {
        team: { plan: "text" },
        user: { plan: ["max", "pro"], seats: "text" },
      });

      yield* describe(other.inProduction.environmentId, {
        user: { city: "text" },
      });

      const after = yield* list({ projectId });
      const again = yield* list({ projectId });

      const stranger = yield* list({ projectId }).pipe(
        outcomeOf,
        Effect.provideService(Access, { roles: Effect.succeed(new Map()) })
      );

      assert.deepStrictEqual([before.attributes, again], [[], after]);

      assert.deepStrictEqual(after.attributes, [
        { attribute: "plan", kind: "team", types: ["text"], values: [] },
        {
          attribute: "plan",
          kind: "user",
          types: [],
          values: ["free", "max", "pro"],
        },
        {
          attribute: "seats",
          kind: "user",
          types: ["number", "text"],
          values: [],
        },
      ]);

      assert.notStrictEqual(after.version, before.version);

      assert.strictEqual(stranger, "ProjectNotFound");
    })
  );

  it.effect("the attributes and the version are from the same moment", () =>
    Effect.gen(function* () {
      const { projectId } = yield* createShop;
      const { provideTo, queries, together } = yield* spyOnDatabase;

      yield* Effect.flatMap(Attributes, ({ list, page }) =>
        Effect.andThen(
          list({ projectId }),
          page({ projectId, query: "", rows: 50 })
        )
      ).pipe(provideTo(Attributes.layer));

      assert.deepStrictEqual(
        [together, queries.mock.calls.length],
        [[3, 3], 6]
      );
    })
  );
});
