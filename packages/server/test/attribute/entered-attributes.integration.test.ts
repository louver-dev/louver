import { assert } from "@effect/vitest";
import type { ProjectId } from "@louver/contracts/id";
import { AttributesPageSchema } from "@louver/contracts/list/attributes/answer";
import type { ProjectRoleSchema } from "@louver/contracts/project/access";
import { Database } from "@louver/db/database";
import { Access } from "@louver/server/access";
import { Attributes } from "@louver/server/attributes";
import { databaseAudit, events } from "@louver/server/audit";
import { AuditLog } from "@louver/server/audit-log";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";

import { selectFrom } from "#test/setup/audit-entries.ts";
import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  createShop,
  outcomeOf,
  serveFirst,
} from "#test/setup/shop.ts";

const planOf = (projectId: ProjectId) => ({
  attribute: "plan",
  kind: "user",
  projectId,
});

const ask = (projectId: ProjectId, had: { readonly known?: string } = {}) =>
  Effect.flatMap(Attributes, ({ page }) =>
    page({ ...had, projectId, query: "", rows: 50 })
  );

const pageOf = (projectId: ProjectId) =>
  Effect.flatMap(
    ask(projectId),
    Schema.decodeUnknownEffect(Schema.toType(AttributesPageSchema))
  );

const rowsIn = (projectId: ProjectId) =>
  Effect.map(pageOf(projectId), ({ rows }) => rows);

const valuesIn = (projectId: ProjectId) =>
  Effect.map(rowsIn(projectId), (rows) =>
    Arr.map(rows, ({ attribute, values }) =>
      Arr.join([attribute, ...values], " ")
    )
  );

const eventsIn = (projectId: ProjectId) =>
  selectFrom(projectId, { subjects: ["attribute"] });

const WithAudit = Attributes.layer.pipe(
  Layer.provideMerge(Services),
  Layer.provide(databaseAudit)
);

onSqlite(WithAudit, (it) => {
  it.effect("what a person enters adds up with what apps describe", () =>
    Effect.gen(function* () {
      const { describe, enter } = yield* Attributes;
      const { inProduction, projectId } = yield* createShop;
      const other = yield* createShop;
      const plan = planOf(projectId);

      yield* describe(inProduction.environmentId, {
        user: { plan: ["free", "pro"], seats: "number" },
      });

      yield* enter({ ...plan, description: ["pro", "max"] });

      yield* enter({ ...plan, attribute: "seats", description: "number" });

      yield* enter({ ...plan, description: "number" });

      yield* enter({ ...plan, attribute: "city", description: "text" });

      const rows = yield* rowsIn(projectId);
      const inOther = yield* rowsIn(other.projectId);

      assert.deepStrictEqual(rows, [
        {
          attribute: "city",
          kind: "user",
          sources: ["person"],
          types: ["text"],
          values: [],
        },
        {
          attribute: "plan",
          kind: "user",
          sources: ["app", "person"],
          types: ["number"],
          values: ["free", "max", "pro"],
        },
        {
          attribute: "seats",
          kind: "user",
          sources: ["app", "person"],
          types: ["number"],
          values: [],
        },
      ]);

      assert.deepStrictEqual(inOther, []);
    })
  );

  it.effect("only a change gets into the audit log, without the values", () =>
    Effect.gen(function* () {
      const { delete: remove, enter } = yield* Attributes;
      const { ofProject } = yield* AuditLog;
      const { projectId } = yield* createShop;
      const plan = planOf(projectId);

      yield* enter({ ...plan, description: ["pro"] });

      yield* enter({ ...plan, description: ["pro"] });

      yield* remove(plan);

      yield* remove(plan);

      const entries = yield* ofProject({ projectId, subjects: ["attribute"] });

      assert.deepStrictEqual(
        Arr.map(entries, ({ event }) => event),
        [
          events["attribute.deleted"].make(plan),
          events["attribute.entered"].make(plan),
        ]
      );
    })
  );

  it.effect("what a person entered stays after the clean-up", () =>
    Effect.gen(function* () {
      const { deleteOld, describe, enter } = yield* Attributes;
      const { inProduction, projectId } = yield* createShop;

      yield* describe(inProduction.environmentId, {
        user: { plan: ["free"] },
      });

      yield* enter({ ...planOf(projectId), description: ["pro"] });

      yield* TestClock.adjust("400 days");

      yield* deleteOld;

      const left = yield* valuesIn(projectId);

      assert.deepStrictEqual(left, ["plan pro"]);
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("a deleted attribute comes back when an app describes it", () =>
    Effect.gen(function* () {
      const { delete: remove, describe, enter } = yield* Attributes;
      const { inProduction, projectId } = yield* createShop;

      const start = describe(inProduction.environmentId, {
        team: { plan: ["free"] },
        user: { plan: ["free"], planned: ["yes"] },
      });

      yield* start;

      yield* enter({ ...planOf(projectId), description: ["pro"] });

      yield* remove(planOf(projectId));

      const deleted = yield* valuesIn(projectId);

      yield* start;

      const again = yield* valuesIn(projectId);

      assert.deepStrictEqual(
        [deleted, again],
        [
          ["plan free", "planned yes"],
          ["plan free", "plan free", "planned yes"],
        ]
      );
    })
  );

  it.effect("people can enter 2,000 values, beside those of the apps", () =>
    Effect.gen(function* () {
      const { describe, enter } = yield* Attributes;
      const { inProduction, projectId } = yield* createShop;
      const plan = planOf(projectId);

      yield* describe(inProduction.environmentId, {
        user: { size: Arr.makeBy(1999, String) },
      });

      yield* enter({ ...plan, description: Arr.makeBy(1999, String) });

      const tooMany = yield* enter({
        ...plan,
        attribute: "city",
        description: ["Bern", "Rome"],
      }).pipe(outcomeOf);

      const last = yield* enter({
        ...plan,
        attribute: "city",
        description: ["Bern"],
      }).pipe(outcomeOf);

      const [city] = yield* valuesIn(projectId);

      const logged = yield* eventsIn(projectId);

      assert.deepStrictEqual(
        [tooMany, last, city],
        ["TooManyAttributes", "Success", "city Bern"]
      );

      assert.lengthOf(logged, 2);
    })
  );

  it.effect("everybody who can change flags can change attributes", () =>
    Effect.gen(function* () {
      const attributes = yield* Attributes;
      const { projectId } = yield* createShop;
      const plan = planOf(projectId);

      const outcomesAs = (
        ...roles: readonly (typeof ProjectRoleSchema.Type)[]
      ) =>
        Effect.forEach(
          [
            attributes.enter({ ...plan, description: "text" }),
            attributes.delete(plan),
          ],
          (change) => outcomeOf(change),
          { concurrency: 1 }
        ).pipe(
          Effect.provideService(Access, {
            roles: Effect.succeed(
              new Map(Arr.map(roles, (role) => [projectId, role] as const))
            ),
          })
        );

      const outcomes = yield* Effect.all(
        [outcomesAs("editor"), outcomesAs("viewer"), outcomesAs()],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(outcomes, [
        ["Success", "Success"],
        ["Forbidden", "Forbidden"],
        ["ProjectNotFound", "ProjectNotFound"],
      ]);
    })
  );

  it.effect("a page is sent again only after a change of it", () =>
    Effect.gen(function* () {
      const { enter } = yield* Attributes;
      const { inProduction, projectId } = yield* createShop;
      const plan = planOf(projectId);

      yield* enter({ ...plan, description: ["pro"] });

      const { digest, version } = yield* pageOf(projectId);

      yield* serveFirst(inProduction, "beta");

      const afterFlag = yield* ask(projectId, { known: digest });

      yield* enter({ ...plan, description: ["free"] });

      const afterValue = yield* ask(projectId, { known: digest });

      assert.deepStrictEqual(
        [afterFlag._tag, afterValue._tag],
        ["Same", "Page"]
      );

      assert.notStrictEqual(afterFlag.version, version);
    })
  );
});

onSqlite(WithAudit, (it) => {
  it.effect("an app brings back what somebody deleted who left at once", () =>
    Effect.gen(function* () {
      const { delete: remove, describe } = yield* Attributes;
      const db = yield* Database;
      const { inProduction, projectId } = yield* createShop;

      const start = describe(inProduction.environmentId, {
        user: { plan: ["free"] },
      });

      yield* start;

      const leaveAfterCommit = Effect.withFiber((caller) =>
        remove(planOf(projectId)).pipe(
          Effect.provideService(Access, {
            roles: Effect.as(
              db.afterCommit(
                Effect.sync(() => {
                  caller.interruptUnsafe();
                })
              ),
              new Map([[projectId, "editor" as const]])
            ),
          })
        )
      );

      const exit = yield* Effect.forkChild(leaveAfterCommit).pipe(
        Effect.flatMap(Fiber.await)
      );

      const deleted = yield* valuesIn(projectId);

      yield* start;

      const again = yield* valuesIn(projectId);

      assert.isTrue(Exit.hasInterrupts(exit));

      assert.deepStrictEqual([deleted, again], [[], ["plan free"]]);
    })
  );
});
