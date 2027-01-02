import { assert, describe, expect, it } from "@effect/vitest";
import type { AuditSubject } from "@louver/contracts/audit/event";
import {
  AuditEventSchema,
  AuditRecordSchema,
  subjectOf,
} from "@louver/contracts/audit/event";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { send } from "#test/setup/send.ts";

const idFields = new Map<AuditSubject, string>([
  ["attribute", "attribute"],
  ["auditLog", "_tag"],
  ["mail", "_tag"],
  ["member", "userId"],
  ["signIn", "userId"],
]);

describe("an entry of the audit log", () => {
  it.effect.prop(
    "arrives as it was sent",
    { record: AuditRecordSchema },
    ({ record }) =>
      Effect.gen(function* () {
        const arrived = yield* send(AuditRecordSchema, record);

        assert.isTrue(Equal.equals(arrived, record));
      })
  );

  it.effect.prop(
    "has the id of what it is about",
    { event: AuditEventSchema },
    ({ event }) =>
      Effect.sync(() => {
        const subject = subjectOf(event);

        expect(event).toHaveProperty(idFields.get(subject) ?? `${subject}Id`);
      })
  );
});
