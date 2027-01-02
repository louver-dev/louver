import type { ProjectId } from "@louver/contracts/id";
import { SamePageSchema } from "@louver/contracts/list/answer";
import { AttributesPageSchema } from "@louver/contracts/list/attributes/answer";
import type {
  AttributesQuestionSchema,
  ListedAttributeSchema,
} from "@louver/contracts/list/attributes/answer";
import { attributesPageOf } from "@louver/contracts/list/attributes/page";
import type { PageCallSchema } from "@louver/contracts/list/question";
import type { KnownAttributesSchema } from "@louver/contracts/sdk/known-attributes";
import { Database } from "@louver/db/database";
import { eq, sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { requireVisible } from "#server/project/access.ts";
import { digestMaker } from "#server/watch/digest.ts";
import { projectVersionReader } from "#server/watch/project-version.ts";

const ShownSchema = Schema.Struct(
  Struct.omit(AttributesPageSchema.fields, ["_tag", "digest", "version"])
);

const sourcesIn = (rows: readonly { readonly source: "app" | "person" }[]) =>
  Arr.filter(["app", "person"] as const, (source) =>
    Arr.some(rows, (row) => row.source === source)
  );

/** Reads what the apps and the people of a project say about each attribute, sorted by kind and name. It fails with `ProjectNotFound` if the caller has no role in the project. */
export const knownAttributesReader = Effect.gen(function* () {
  const db = yield* Database;
  const makeDigest = yield* digestMaker;
  const digestOf = makeDigest(ShownSchema);
  const { attributes, enteredAttributes: entered } = db.tables;
  const versionOf = yield* projectVersionReader;

  const read = Effect.fnUntraced(function* (projectId: ProjectId) {
    yield* requireVisible(projectId);

    const rows = yield* db
      .select({
        attribute: attributes.attribute,
        kind: attributes.kind,
        source: sql<"app" | "person">`'app'`.as("source"),
        type: attributes.type,
        value: attributes.value,
      })
      .from(attributes)
      .where(eq(attributes.projectId, projectId))
      .unionAll(
        db
          .select({
            attribute: entered.attribute,
            kind: entered.kind,
            source: sql<"app" | "person">`'person'`.as("source"),
            type: entered.type,
            value: entered.value,
          })
          .from(entered)
          .where(eq(entered.projectId, projectId))
      )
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

    return Arr.map(known, (same) => {
      const [{ attribute, kind }] = same;

      const [values, types] = Arr.partition(same, ({ type, value }) =>
        type === "value" ? Result.succeed(value) : Result.fail(type)
      );

      return {
        attribute,
        kind,
        sources: sourcesIn(same),
        types: Arr.dedupeAdjacent(types),
        values: Arr.dedupeAdjacent(values),
      } satisfies typeof ListedAttributeSchema.Type;
    });
  });

  return {
    list: Effect.fn("Attributes.list")(function* ({
      projectId,
    }: {
      readonly projectId: ProjectId;
    }) {
      const known = yield* read(projectId);

      return {
        attributes: Arr.map(known, Struct.omit(["sources"])),
        version: yield* versionOf(projectId),
      } satisfies typeof KnownAttributesSchema.Type;
    }, db.snapshot),
    page: Effect.fn("Attributes.page")(function* ({
      known,
      projectId,
      ...search
    }: typeof AttributesQuestionSchema.Type & typeof PageCallSchema.Type) {
      const found = yield* read(projectId);
      const shown = attributesPageOf(found, search);
      const digest = yield* digestOf(shown);
      const version = yield* versionOf(projectId);

      return digest === known
        ? SamePageSchema.make({ version })
        : AttributesPageSchema.make({ ...shown, digest, version });
    }, db.snapshot),
  };
});
