import type { AuditRecordSchema } from "@louver/contracts/audit/event";
import type { ProjectId } from "@louver/contracts/id";
import { Database } from "@louver/db/database";
import {
  namedRecord,
  peopleInRecord,
  thingsIn,
} from "@louver/rpc/named-record";
import type { NamedRecordSchema } from "@louver/rpc/named-record";
import { inArray } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Struct from "effect/Struct";

import { mentionedPeople } from "#server/audit/mentioned-people.ts";

import { AuditLog } from "./audit-log.ts";

type AuditRecord = typeof AuditRecordSchema.Type;

type NamedRecord = typeof NamedRecordSchema.Type;

type Reads = AuditLog["Service"];

const shown = ["id", "key", "name", "projectId"] as const;

const readSome = <Id, Row, E, R>(
  ids: readonly (Id | undefined)[],
  select: (some: readonly Id[]) => Effect.Effect<readonly Row[], E, R>
) => {
  const some = Arr.dedupe(Arr.filter(ids, (id) => id !== undefined));

  return Arr.isReadonlyArrayEmpty(some) ? Effect.succeed([]) : select(some);
};

/** The `AuditLog` for a page that shows it: each entry has the current names of what it is about. */
export class NamedAuditLog extends Context.Service<
  NamedAuditLog,
  {
    readonly [K in keyof Reads]: (
      page: Parameters<Reads[K]>[0]
    ) => Effect.Effect<
      readonly NamedRecord[],
      Effect.Error<ReturnType<Reads[K]>>
    >;
  }
>()("@louver/server/project/named-audit-log/NamedAuditLog") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const log = yield* AuditLog;
      const db = yield* Database;
      const { environments, flags, projects, segments } = db.tables;

      const peopleIn = yield* mentionedPeople(
        (records: readonly AuditRecord[]) =>
          Arr.flatMap(records, (record) => {
            const { actor, user } = peopleInRecord(record);

            return [actor, user];
          })
      );

      const read = <
        Named extends typeof environments | typeof flags | typeof segments,
      >(
        table: Named,
        ids: readonly (Named["$inferSelect"]["id"] | undefined)[]
      ) =>
        readSome(ids, (some) =>
          db
            .select(Struct.pick(table, shown))
            .from(table)
            .where(inArray(table.id, some))
        );

      const readProjects = (ids: readonly (ProjectId | undefined)[]) =>
        readSome(ids, (some) =>
          db
            .select({
              ...Struct.pick(projects, ["id", "key", "name"]),
              projectId: projects.id,
            })
            .from(projects)
            .where(inArray(projects.id, some))
        );

      const withNames = Effect.fnUntraced(function* (
        records: readonly AuditRecord[]
      ) {
        const ids = Arr.map(records, (record) => thingsIn(record));

        const existing = yield* Effect.all(
          {
            environment: read(
              environments,
              Arr.map(ids, ({ environment }) => environment)
            ),
            flag: read(
              flags,
              Arr.map(ids, ({ flag }) => flag)
            ),
            people: peopleIn(records),
            project: readProjects(Arr.map(ids, ({ project }) => project)),
            segment: read(
              segments,
              Arr.map(ids, ({ segment }) => segment)
            ),
          },
          { concurrency: "unbounded" }
        );

        return Arr.map(records, (record) => namedRecord(record, existing));
      }, Effect.orDie);

      return NamedAuditLog.of({
        ofInstallation: (page) =>
          Effect.flatMap(log.ofInstallation(page), withNames),
        ofProject: (page) => Effect.flatMap(log.ofProject(page), withNames),
      });
    })
  );
}
