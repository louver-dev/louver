import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import type {
  AttributeDescriptionSchema,
  DescribedContextsSchema,
} from "@louver/contracts/sdk/contexts";
import { TooManyAttributes } from "@louver/contracts/sdk/contexts";
import type { KnownAttributesSchema } from "@louver/contracts/sdk/known-attributes";
import { Database } from "@louver/db/database";
import { and, eq, lt } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Cache from "effect/Cache";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as HashMap from "effect/HashMap";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Result from "effect/Result";

import { ProjectRows } from "#server/project/rows.ts";

import { knownAttributesReader } from "./known-attributes.ts";

const mostRows = 2000;
const rowsAtOnce = 16;
const mostInMemory = 100;

const typesIn = (description: typeof AttributeDescriptionSchema.Type) =>
  Predicate.isString(description)
    ? { type: description, values: [""] }
    : { type: "value" as const, values: Arr.dedupe(description) };

const rowsOf = (contexts: typeof DescribedContextsSchema.Type) =>
  Arr.flatMap(Record.toEntries(contexts), ([kind, described]) =>
    Arr.flatMap(Record.toEntries(described), ([attribute, description]) => {
      const { type, values } = typesIn(description);

      return Arr.map(values, (value) => ({ attribute, kind, type, value }));
    })
  );

type Row = ReturnType<typeof rowsOf>[number];

const identityOf = ({ attribute, kind, type, value }: Row) => [
  kind,
  attribute,
  type,
  value,
];

/** What the apps of a project say about the attributes of their users. Two apps, or two versions of one, add up. */
export class Attributes extends Context.Service<
  Attributes,
  {
    /** Stores what an app says, for the whole project of its environment. Open pages load the project again if something is new, but the flags of the apps stay as they are. It writes the time of a known attribute only once a day, and remembers for an hour what it stored, so many apps that start at once do not slow down the others. If the project gets too many attributes and values, it fails and stores nothing new. */
    readonly describe: (
      environmentId: EnvironmentId,
      contexts: typeof DescribedContextsSchema.Type
    ) => Effect.Effect<void, TooManyAttributes>;
    /** Returns what the apps of a project say about each attribute, sorted by kind and name. It fails with `ProjectNotFound` if the caller has no role in the project. */
    readonly list: (project: {
      readonly projectId: ProjectId;
    }) => Effect.Effect<typeof KnownAttributesSchema.Type, ProjectNotFound>;
    /** Deletes what no app said for about 30 days. */
    readonly deleteOld: Effect.Effect<void>;
  }
>()("@louver/server/attribute/attributes") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const { renewProject } = yield* ProjectRows;
      const { attributes, environments } = db.tables;
      const readKnown = yield* knownAttributesReader;

      const compare = Effect.fnUntraced(function* (
        projectId: ProjectId,
        sent: readonly Row[]
      ) {
        const now = yield* DateTime.now;

        const stored = yield* db
          .select()
          .from(attributes)
          .where(eq(attributes.projectId, projectId));

        const times = HashMap.fromIterable(
          Arr.map(stored, (row) => [identityOf(row), row.lastSentAt] as const)
        );

        const isOld = (time: Date) =>
          time <= now.pipe(DateTime.subtract({ days: 1 }), DateTime.toDate);

        const [added, known] = Arr.partition(sent, (row) =>
          HashMap.has(times, identityOf(row))
            ? Result.fail(row)
            : Result.succeed(row)
        );

        return {
          added,
          isFull: stored.length + added.length > mostRows,
          old: Arr.filter(known, (row) =>
            times.pipe(HashMap.get(identityOf(row)), Option.exists(isOld))
          ),
        };
      });

      const write = Effect.fnUntraced(function* (
        projectId: ProjectId,
        rows: readonly Row[]
      ) {
        const lastSentAt = yield* DateTime.nowAsDate;

        yield* Effect.forEach(
          Arr.chunksOf(rows, rowsAtOnce),
          (some) =>
            db
              .insert(attributes)
              .values(
                Arr.map(some, (row) => ({ ...row, lastSentAt, projectId }))
              )
              .onConflictDoUpdate({
                set: { lastSentAt },
                target: [
                  attributes.projectId,
                  attributes.kind,
                  attributes.attribute,
                  attributes.type,
                  attributes.value,
                ],
              }),
          { concurrency: 1, discard: true }
        );
      });

      const store = Effect.fnUntraced(function* (
        projectId: ProjectId,
        sent: readonly Row[]
      ) {
        const { added, isFull, old } = yield* compare(projectId, sent);

        yield* write(projectId, old);

        if (added.length === 0) {
          return true;
        }

        if (!isFull) {
          yield* write(projectId, added);

          yield* renewProject(projectId);
        }

        return !isFull;
      });

      const storeIfNeeded = Effect.fnUntraced(function* (
        projectId: ProjectId,
        sent: readonly Row[]
      ) {
        const { added, old } = yield* compare(projectId, sent);

        return added.length + old.length === 0
          ? true
          : yield* db.transaction(store(projectId, sent));
      });

      const deleteOld = Effect.gen(function* () {
        const time = yield* DateTime.now;

        const isOld = lt(
          attributes.lastSentAt,
          time.pipe(DateTime.subtract({ days: 30 }), DateTime.toDate)
        );

        const projects = yield* db
          .select({ projectId: attributes.projectId })
          .from(attributes)
          .where(isOld)
          .groupBy(attributes.projectId);

        yield* Effect.forEach(
          projects,
          ({ projectId }) =>
            db
              .delete(attributes)
              .where(and(eq(attributes.projectId, projectId), isOld))
              .pipe(Effect.andThen(renewProject(projectId)), db.transaction),
          { concurrency: 1, discard: true }
        );
      }).pipe(Effect.withSpan("Attributes.deleteOld"));

      const describe = Effect.fn("Attributes.describe")(
        ([environmentId, contexts]: Parameters<
          Attributes["Service"]["describe"]
        >) =>
          db
            .select({ projectId: environments.projectId })
            .from(environments)
            .where(eq(environments.id, environmentId))
            .pipe(
              Effect.flatMap(
                Effect.forEach(
                  ({ projectId }) => storeIfNeeded(projectId, rowsOf(contexts)),
                  { concurrency: 1 }
                )
              ),
              Effect.filterOrFail(
                (stored) => !Arr.contains(stored, false),
                () => new TooManyAttributes()
              ),
              Effect.asVoid
            ),
        Effect.catchTags({
          EffectDrizzleQueryError: Effect.die,
          ProjectNotFound: Effect.die,
        })
      );

      const described = yield* Cache.makeWith(describe, {
        capacity: mostInMemory,
        timeToLive: Exit.match({
          onFailure: () => "1 minute" as const,
          onSuccess: () => "1 hour" as const,
        }),
      });

      return Attributes.of({
        list: Effect.fn("Attributes.list")(({ projectId }) =>
          readKnown(projectId)
        ),
        deleteOld: Effect.orDie(deleteOld),
        describe: (...asked) => {
          const [, contexts] = asked;

          return rowsOf(contexts).length > mostRows
            ? describe(asked)
            : Cache.get(described, asked);
        },
      });
    })
  ).pipe(Layer.provide(ProjectRows.layer));
}
