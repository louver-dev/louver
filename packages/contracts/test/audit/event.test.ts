import { assert, describe, expect, it } from "@effect/vitest";
import {
  AuditEventSchema,
  AuditRecordSchema,
  subjectOf,
} from "@louver/contracts/audit/event";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { send } from "#test/setup/send.ts";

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

        expect(event).toHaveProperty(
          subject === "member" || subject === "signIn"
            ? "userId"
            : `${subject}Id`
        );
      })
  );
});
