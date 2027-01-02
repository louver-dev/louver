import type {
  ChangedTimesSchema,
  EntryTimesSchema,
} from "@louver/contracts/audit/entry-times";
import { defaultEntryTimes } from "@louver/contracts/audit/entry-times";
import { AuditSubjectSchema } from "@louver/contracts/audit/event";
import { Forbidden } from "@louver/contracts/project/access";
import { Database } from "@louver/db/database";
import { and, eq, inArray, lt, or, sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Layer from "effect/Layer";
import * as Str from "effect/String";

import { Audit, events } from "#server/audit/audit.ts";

import { requireOwner } from "./access.ts";
import { requireSession } from "./caller-session.ts";

type Times = typeof EntryTimesSchema.Type;

type ChangedTimes = typeof ChangedTimesSchema.Type;

const otherSubjects = Arr.filter(
  AuditSubjectSchema.literals,
  (subject) => subject !== "signIn"
);

const hex = 16;
const timeDigits = 12;
const firstDigits = 8;

const noId = "";

const firstIdAfter = (time: Times["others"], now: DateTime.DateTime) => {
  if (time === "forever") {
    return noId;
  }

  const millis = now.pipe(
    DateTime.subtractDuration(time),
    DateTime.toEpochMillis
  );

  const digits = Str.padStart(timeDigits, "0")(millis.toString(hex));

  return `${Str.slice(0, firstDigits)(digits)}-${Str.slice(firstDigits)(digits)}`;
};

/** How long the entries of the audit log stay. It counts for the whole installation. */
export class EntryTimes extends Context.Service<
  EntryTimes,
  {
    /** The times that are saved, and how many entries are `old` if an owner saves `changed` now. Needs an owner. */
    readonly load: (
      changed: ChangedTimes
    ) => Effect.Effect<
      { readonly old: number; readonly saved: Times },
      Forbidden
    >;
    /** Changes only the times in `changed`, so two owners can change one each. Needs an owner. The audit log says who did it, if something is different then. */
    readonly set: (changed: ChangedTimes) => Effect.Effect<void, Forbidden>;
    /** Deletes at most `most` entries that are older than the times allow, and returns how many. It reads the times again each time, so a longer time counts at once. */
    readonly deleteSome: (most: number) => Effect.Effect<number>;
  }
>()("@louver/server/project/entry-times/EntryTimes") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const audit = yield* Audit;
      const db = yield* Database;
      const { auditEvents, entryTimes } = db.tables;
      const { id, subject } = auditEvents;

      const read = db
        .select({ times: entryTimes.times })
        .from(entryTimes)
        .pipe(
          Effect.map(([saved]) => saved?.times ?? defaultEntryTimes),
          Effect.orDie
        );

      const isOld = Effect.fnUntraced(function* ({ others, signIns }: Times) {
        const now = yield* DateTime.now;

        return or(
          and(
            eq(subject, "signIn"),
            lt(sql`${id}`, firstIdAfter(signIns, now))
          ),
          and(
            inArray(subject, otherSubjects),
            lt(sql`${id}`, firstIdAfter(others, now))
          )
        );
      });

      return EntryTimes.of({
        deleteSome: Effect.fn("EntryTimes.deleteSome")((most) =>
          db.transaction(
            Effect.gen(function* () {
              const condition = yield* Effect.flatMap(read, isOld);

              const some = db
                .select({ id })
                .from(auditEvents)
                .where(condition)
                .limit(most);

              const deleted = yield* db
                .delete(auditEvents)
                .where(inArray(id, some))
                .returning({ id });

              return deleted.length;
            })
          )
        ),

        load: Effect.fn("EntryTimes.load")(function* (changed) {
          yield* requireOwner;

          return yield* db.snapshot(
            Effect.gen(function* () {
              const saved = yield* read;
              const condition = yield* isOld({ ...saved, ...changed });
              const old = yield* db.$count(auditEvents, condition);

              return { old, saved };
            })
          );
        }),

        set: Effect.fn("EntryTimes.set")((changed) =>
          db.transaction(
            Effect.gen(function* () {
              yield* requireSession(() => new Forbidden({ needs: "owner" }));

              yield* requireOwner;

              const before = yield* read;
              const times = { ...before, ...changed };

              if (Equal.equals(before, times)) {
                return;
              }

              yield* db
                .insert(entryTimes)
                .values({ id: "installation", times })
                .onConflictDoUpdate({ set: { times }, target: entryTimes.id });

              yield* audit.record(events["auditLog.timesSet"].make(times));
            })
          )
        ),
      });
    })
  );
}
