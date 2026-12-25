import {
  AuditEventSchema,
  AuditRecordIdSchema,
  subjectOf,
} from "@louver/contracts/audit-event";
import { Database } from "@louver/db/database";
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

export const databaseAudit = Layer.effect(
  Audit,
  Effect.gen(function* () {
    const { insert, tables } = yield* Database;
    const { uuidV7 } = yield* SecureRandom.SecureRandom;

    const record = Effect.fn("Audit.record")(function* (
      event: typeof AuditEventSchema.Type
    ) {
      const uuid = yield* uuidV7();

      yield* insert(tables.auditEvents).values({
        actorId: yield* Actor,
        createdAt: yield* DateTime.nowAsDate,
        environmentId:
          "environmentId" in event ? event.environmentId : undefined,
        id: AuditRecordIdSchema.make(uuid),
        projectId: "projectId" in event ? event.projectId : undefined,
        subject: subjectOf(event),
        event,
      });
    }, Effect.orDie);

    return { record };
  })
).pipe(Layer.provide(SecureRandom.layerWebCrypto));
