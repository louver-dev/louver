import type { ProjectId } from "@louver/contracts/id";
import { TooManyAttributes } from "@louver/contracts/sdk/contexts";
import type {
  AttributeDescriptionSchema,
  AttributeRefSchema,
} from "@louver/contracts/sdk/contexts";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HashSet from "effect/HashSet";

import { Audit, events } from "#server/audit/audit.ts";
import { ProjectRows } from "#server/project/rows.ts";

import { identityOf, mostRows, rowsAtOnce, rowsOf } from "./rows.ts";

/** An attribute in a project. */
export type AttributeOfProject = typeof AttributeRefSchema.Type & {
  readonly projectId: ProjectId;
};

/** Changes what people say about the attributes of a project. Everybody who can change flags can do it. */
export const enteredAttributes = Effect.gen(function* () {
  const audit = yield* Audit;
  const db = yield* Database;
  const { writeProject } = yield* ProjectRows;
  const { attributes, enteredAttributes: entered } = db.tables;

  const enter = Effect.fn("Attributes.enter")(({
    description,
    ...ref
  }: AttributeOfProject & {
    readonly description: typeof AttributeDescriptionSchema.Type;
  }) => {
    const { attribute, kind, projectId } = ref;

    return writeProject(
      projectId,
      "editor",
      Effect.gen(function* () {
        const stored = yield* db
          .select()
          .from(entered)
          .where(eq(entered.projectId, projectId));

        const known = HashSet.fromIterable(
          Arr.map(stored, (row) => identityOf(row))
        );

        const added = Arr.map(
          Arr.filter(
            rowsOf({ [kind]: { [attribute]: description } }),
            (row) => !HashSet.has(known, identityOf(row))
          ),
          (row) => ({ ...row, projectId })
        );

        yield* stored.length + added.length > mostRows
          ? new TooManyAttributes()
          : Effect.void;

        yield* Effect.forEach(
          Arr.chunksOf(added, rowsAtOnce),
          (rows) => db.insert(entered).values(rows),
          { concurrency: 1, discard: true }
        );

        if (added.length > 0) {
          yield* audit.record(events["attribute.entered"].make(ref));
        }
      })
    );
  });

  const remove = Effect.fn("Attributes.delete")((ref: AttributeOfProject) => {
    const { attribute, kind, projectId } = ref;

    return writeProject(
      projectId,
      "editor",
      Effect.gen(function* () {
        const deleted = yield* Effect.forEach(
          [attributes, entered],
          (table) =>
            db
              .delete(table)
              .where(
                and(
                  eq(table.projectId, projectId),
                  eq(table.kind, kind),
                  eq(table.attribute, attribute)
                )
              )
              .returning({ type: table.type }),
          { concurrency: 1 }
        );

        if (Arr.some(deleted, (rows) => rows.length > 0)) {
          yield* audit.record(events["attribute.deleted"].make(ref));
        }
      })
    );
  });

  return { delete: remove, enter };
});
