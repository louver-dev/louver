import { AuditEventSchema } from "@louver/contracts/audit/event";
import type {
  AuditRecordIdSchema,
  AuditRecordSchema,
} from "@louver/contracts/audit/event";
import type { UserEntrySchema } from "@louver/contracts/audit/user-data";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { and, eq, gt, or, sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

type AuditRecord = typeof AuditRecordSchema.Type;

const mostEntries = 1000;

const decodeEvent = Schema.decodeUnknownEffect(AuditEventSchema);

const splitEvent = (event: AuditRecord["event"]) => {
  if (!("userId" in event)) {
    const { _tag: tag, ...details } = event;

    return { details, tag, user: Option.none() };
  }

  const { _tag: tag, userId: id, userName: name, ...details } = event;

  return { details, tag, user: Option.some({ id, name }) };
};

const entryFor = (
  reader: UserId,
  { actorId, actorName, createdAt, event }: Omit<AuditRecord, "id">
) => {
  const { details, tag, user } = splitEvent(event);

  const personOf = (id: string) =>
    id === reader ? ("thisUser" as const) : ("anotherUser" as const);

  const entry: typeof UserEntrySchema.Type = {
    createdAt,
    details,
    about: Option.map(user, ({ id }) => personOf(id)),
    by: Option.map(Option.fromNullOr(actorId), (id) => personOf(id)),
    event: tag,
    name:
      actorId === reader
        ? Option.fromNullOr(actorName)
        : Option.flatMapNullishOr(user, ({ name }) => name),
  };

  return entry;
};

/** Reads what the audit log says about a user: what they changed, and what others changed about them. An answer has up to 1,000 entries, the oldest first. For the next ones, pass its `next` as `after`. */
export const userEntriesReader = Effect.map(Database, (db) => {
  const { auditEvents } = db.tables;
  const { actorId, event, id } = auditEvents;

  return Effect.fnUntraced(function* ({
    after = "",
    userId,
  }: {
    readonly after?: typeof AuditRecordIdSchema.Type | "";
    readonly userId: UserId;
  }) {
    const rows = yield* db
      .select()
      .from(auditEvents)
      .where(
        and(
          gt(sql`${id}`, after),
          or(eq(actorId, userId), eq(sql`(${event} ->> 'userId')`, userId))
        )
      )
      .orderBy(id)
      .limit(mostEntries);

    const entries = yield* Effect.forEach(
      rows,
      (row) =>
        Effect.map(decodeEvent(row.event), (known) =>
          entryFor(userId, { ...row, event: known })
        ),
      { concurrency: 1 }
    );

    const next = Option.map(Arr.get(rows, mostEntries - 1), (last) => last.id);

    return { entries, next };
  }, Effect.orDie);
});
