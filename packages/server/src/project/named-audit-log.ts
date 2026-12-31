import type { AuditRecordSchema } from "@louver/contracts/audit-event";
import { Database } from "@louver/db/database";
import { namedRecord, thingsIn } from "@louver/rpc/named-record";
import type {
  ExistingThing,
  NamedRecordSchema,
} from "@louver/rpc/named-record";
import { inArray } from "drizzle-orm";
import type { EffectDrizzleQueryError as QueryFailed } from "drizzle-orm/effect-core/errors";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Struct from "effect/Struct";

import { AuditLog } from "./audit-log.ts";

type AuditRecord = typeof AuditRecordSchema.Type;

type NamedRecord = typeof NamedRecordSchema.Type;

type Reads = AuditLog["Service"];

const shown = ["id", "key", "name", "projectId"] as const;

const read = <Id>(
  ids: readonly (Id | undefined)[],
  rowsOf: (ids: Id[]) => Effect.Effect<readonly ExistingThing[], QueryFailed>
) => {
  const some = Arr.dedupe(Arr.filter(ids, (id) => id !== undefined));

  return Arr.isReadonlyArrayEmpty(some) ? Effect.succeed([]) : rowsOf(some);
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
      const { select, tables } = yield* Database;
      const { environments, flags, segments } = tables;

      const withNames = Effect.fnUntraced(function* (
        records: readonly AuditRecord[]
      ) {
        const ids = Arr.map(records, (record) => thingsIn(record));

        const existing = yield* Effect.all(
          {
            environment: read(
              Arr.map(ids, ({ environment }) => environment),
              (some) =>
                select(Struct.pick(environments, shown))
                  .from(environments)
                  .where(inArray(environments.id, some))
            ),
            flag: read(
              Arr.map(ids, ({ flag }) => flag),
              (some) =>
                select(Struct.pick(flags, shown))
                  .from(flags)
                  .where(inArray(flags.id, some))
            ),
            segment: read(
              Arr.map(ids, ({ segment }) => segment),
              (some) =>
                select(Struct.pick(segments, shown))
                  .from(segments)
                  .where(inArray(segments.id, some))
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
