import type { ProjectId } from "@louver/contracts/id";
import type {
  KnownAttributeSchema,
  KnownAttributesSchema,
} from "@louver/contracts/sdk/known-attributes";
import { Database } from "@louver/db/database";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";

import { requireVisible } from "#server/project/access.ts";
import { projectVersionReader } from "#server/watch/project-version.ts";

/** Reads what the apps of a project say about each attribute, sorted by kind and name. It fails with `ProjectNotFound` if the caller has no role in the project. */
export const knownAttributesReader = Effect.gen(function* () {
  const db = yield* Database;
  const { attributes } = db.tables;
  const versionOf = yield* projectVersionReader;

  return Effect.fnUntraced(function* (projectId: ProjectId) {
    yield* requireVisible(projectId);

    const version = yield* versionOf(projectId);

    const rows = yield* db
      .select()
      .from(attributes)
      .where(eq(attributes.projectId, projectId))
      .orderBy(
        attributes.kind,
        attributes.attribute,
        attributes.type,
        attributes.value
      );

    const known = Arr.match(rows, {
      onEmpty: () => [],
      onNonEmpty: Arr.groupWith(
        (row, next) =>
          row.kind === next.kind && row.attribute === next.attribute
      ),
    });

    return {
      attributes: Arr.map(known, (same) => {
        const [{ attribute, kind }] = same;

        const [values, types] = Arr.partition(same, ({ type, value }) =>
          type === "value" ? Result.succeed(value) : Result.fail(type)
        );

        return {
          attribute,
          kind,
          types,
          values,
        } satisfies typeof KnownAttributeSchema.Type;
      }),
      version,
    } satisfies typeof KnownAttributesSchema.Type;
  }, db.snapshot);
});
