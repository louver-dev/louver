import {
  AuditEventSchema,
  AuditRecordIdSchema,
  subjectOf,
} from "@louver/contracts/audit-event";
import { Database } from "@louver/db/database";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Actor } from "./actor.ts";

export const events = AuditEventSchema.cases;

export const Audit = Context.Reference<{
  readonly record: (event: typeof AuditEventSchema.Type) => Effect.Effect<void>;
}>("@louver/server/audit/audit", {
  defaultValue: () => ({ record: () => Effect.void }),
});

const noNames: ReadonlyMap<string, string> = new Map();

/** Finds the names of users by their ids. By default, it finds none, because apps can have their own users. */
export const UserNames = Context.Reference<
  (ids: readonly string[]) => Effect.Effect<ReadonlyMap<string, string>>
>("@louver/server/audit/audit/UserNames", {
  defaultValue: () => () => Effect.succeed(noNames),
});

/** Stores each change in the transaction that makes it. The log keeps the names that the users have at that time. */
export const databaseAudit = Layer.effect(
  Audit,
  Effect.gen(function* () {
    const { insert, tables } = yield* Database;
    const { uuidV7 } = yield* SecureRandom.SecureRandom;
    const namesOf = yield* UserNames;

    const record = Effect.fn("Audit.record")(function* (
      event: typeof AuditEventSchema.Type
    ) {
      const uuid = yield* uuidV7();
      const actorId = yield* Actor;
      const userId = "userId" in event ? event.userId : undefined;
      const ids = Arr.filter([actorId, userId], (id) => id !== undefined);
      const names = ids.length === 0 ? noNames : yield* namesOf(ids);

      const nameOf = (id: string | undefined) =>
        id === undefined ? undefined : names.get(id);

      const userName = nameOf(userId);

      yield* insert(tables.auditEvents).values({
        createdAt: yield* DateTime.nowAsDate,
        environmentId:
          "environmentId" in event ? event.environmentId : undefined,
        id: AuditRecordIdSchema.make(uuid),
        projectId: "projectId" in event ? event.projectId : undefined,
        subject: subjectOf(event),
        actorName: nameOf(actorId),
        event: userName === undefined ? event : { ...event, userName },
        actorId,
      });
    }, Effect.orDie);

    return { record };
  })
).pipe(Layer.provide(SecureRandom.layerWebCrypto));
