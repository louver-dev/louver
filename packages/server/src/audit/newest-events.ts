import { AuditSubjectSchema } from "@louver/contracts/audit/event";
import type { AuditRecordSchema } from "@louver/contracts/audit/event";
import { auditPageSize, newestFirst } from "@louver/contracts/audit/filter";
import type { AuditFilterSchema } from "@louver/contracts/audit/filter";
import type { ProjectId } from "@louver/contracts/id";
import { Database } from "@louver/db/database";
import type { AnyColumn, SQL, SQLWrapper } from "drizzle-orm";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

const afterEveryId = "z";

const isFrequent = Schema.is(
  AuditSubjectSchema.pick(["flag", "segment", "signIn"])
);

const comma = sql`, `;

const tupleOf = (parts: readonly SQLWrapper[]) =>
  sql`(${sql.join([...parts], comma)})`;

const withoutIndex = (column: AnyColumn) => sql`(${column} || '')`;

const expectingMany = (condition: SQL | undefined) =>
  condition === undefined ? undefined : sql`COALESCE(${condition}, false)`;

const subjectsOf = ({
  flagIds = [],
  subjects = [],
}: typeof AuditFilterSchema.Type) =>
  flagIds.length > 0 && (subjects.length === 0 || subjects.includes("flag"))
    ? (["flag"] as const)
    : subjects;

/** Reads one page of the stored events that match every filter, newest first. It reads with an index of one filter, so it does not read the whole log to find a few events. The filter by flags has no index: it reads all events of flags in the project, until the page is full. For an environment, Postgres expects that only a few events fit the other filters, and would sort all events of the environment first. `COALESCE` hides these filters from its estimate. */
export const newestEventsReader = Effect.gen(function* () {
  const db = yield* Database;
  const { auditEvents } = db.tables;
  const { actorId, environmentId, id, projectId, subject } = auditEvents;

  const readWhere = (
    place: readonly (readonly [AnyColumn, string])[],
    conditions: readonly (SQL | undefined)[],
    before: string
  ) => {
    const columns = Arr.map(place, ([column]) => column);
    const values = Arr.map(place, ([, value]) => sql`${value}`);
    const end = sql`${before}`;
    const order = [...columns, id];

    return db
      .select({
        actorName: auditEvents.actorName,
        createdAt: auditEvents.createdAt,
        event: auditEvents.event,
        actorId,
        id,
      })
      .from(auditEvents)
      .where(
        and(
          place.length === 0
            ? undefined
            : sql`${tupleOf(columns)} >= ${tupleOf(values)}`,
          sql`${tupleOf(order)} < ${tupleOf([...values, end])}`,
          ...conditions
        )
      )
      .orderBy(...Arr.map(order, (column) => desc(column)))
      .limit(auditPageSize);
  };

  return Effect.fnUntraced(function* (
    page: typeof AuditFilterSchema.Type & {
      readonly before?: (typeof AuditRecordSchema.Type)["id"];
      readonly from?: (typeof AuditRecordSchema.Type)["id"];
      readonly projectId?: ProjectId;
    }
  ) {
    const { actorIds = [], environmentIds = [], flagIds = [] } = page;
    const { from = "", projectId: project } = page;
    const { before = `${from}${afterEveryId}` } = page;
    const subjects = subjectsOf(page);
    const ofSubjects = { column: subject, values: subjects };

    const fitsFlags = Arr.isReadonlyArrayNonEmpty(flagIds)
      ? inArray(sql`(${auditEvents.event} ->> 'flagId')`, flagIds)
      : undefined;

    const ofOthers = [
      { column: actorId, values: actorIds },
      { column: environmentId, values: environmentIds },
    ];

    const [first, ...others] = Arr.filter<{
      readonly column: AnyColumn;
      readonly values: readonly string[];
    }>(
      Arr.some(subjects, (one) => isFrequent(one))
        ? [...ofOthers, ofSubjects]
        : [ofSubjects, ...ofOthers],
      ({ values }) => values.length > 0
    );

    const inProject =
      project === undefined ? [] : [[projectId, project] as const];

    if (first === undefined) {
      return yield* readWhere(inProject, [], before);
    }

    const fitsOthers = [
      ...Arr.map(others, (other) =>
        inArray(withoutIndex(other.column), other.values)
      ),
      fitsFlags,
    ];

    const fitsProject =
      project === undefined ? undefined : eq(projectId, project);

    const pages = yield* Effect.forEach(
      Arr.dedupe(first.values),
      (value) =>
        first.column === environmentId
          ? readWhere(
              [[environmentId, value]],
              [expectingMany(and(fitsProject, ...fitsOthers))],
              before
            )
          : readWhere(
              [...inProject, [first.column, value]],
              fitsOthers,
              before
            ),
      { concurrency: 5 }
    );

    return Arr.take(Arr.sort(pages.flat(), newestFirst), auditPageSize);
  });
});
