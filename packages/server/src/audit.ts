import { AuditEventSchema } from "@louver/contracts/audit-event";
import { Database } from "@louver/db/database";
import { Context, DateTime, Effect, Layer } from "effect";
import { SecureRandom, layerWebCrypto } from "effect/crypto/SecureRandom";

import { Actor } from "#server/actor.ts";

export const events = AuditEventSchema.cases;

export const Audit = Context.Reference<{
  readonly record: (event: typeof AuditEventSchema.Type) => Effect.Effect<void>;
}>("@louver/server/audit", {
  defaultValue: () => ({ record: () => Effect.void }),
});

export const databaseAudit = Layer.effect(
  Audit,
  Effect.gen(function* () {
    const { insert, tables } = yield* Database;
    const { uuidV7 } = yield* SecureRandom;

    const record = Effect.fn("Audit.record")(function* (
      event: typeof AuditEventSchema.Type
    ) {
      yield* insert(tables.auditEvents).values({
        actorId: yield* Actor,
        createdAt: yield* DateTime.nowAsDate,
        environmentId: "environmentId" in event ? event.environmentId : null,
        id: yield* uuidV7(),
        projectId: "projectId" in event ? event.projectId : null,
        event,
      });
    }, Effect.orDie);

    return { record };
  })
).pipe(Layer.provide(layerWebCrypto));
