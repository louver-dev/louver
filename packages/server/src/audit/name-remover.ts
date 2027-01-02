import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";

import { Audit, events } from "./audit.ts";

/** Takes the name of a user out of every entry of the audit log, and then records `user.nameRemoved`. Without an entry with the name, it does nothing. All entries keep the id of the user. Delete the user first, because new entries get the name of everybody who exists. */
export const nameRemover = Effect.gen(function* () {
  const audit = yield* Audit;
  const db = yield* Database;
  const { auditEvents } = db.tables;
  const { actorId, actorName, event, id } = auditEvents;

  return Effect.fnUntraced(function* (userId: UserId) {
    const asActor = yield* db
      .update(auditEvents)
      .set({ actorName: sql`null` })
      .where(and(eq(actorId, userId), isNotNull(actorName)))
      .returning({ id });

    const asSubject = yield* db
      .update(auditEvents)
      .set({ event: sql`json_remove(${event}, '$.userName')` })
      .where(
        and(
          eq(sql`(${event} ->> 'userId')`, userId),
          isNotNull(sql`(${event} ->> 'userName')`)
        )
      )
      .returning({ id });

    if (asActor.length + asSubject.length > 0) {
      yield* audit.record(events["user.nameRemoved"].make({ userId }));
    }
  }, Effect.orDie);
});
