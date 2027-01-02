import { defaultEntryTimes } from "@louver/contracts/audit/entry-times";
import {
  AuditEventSchema,
  AuditRecordIdSchema,
  AuditRecordSchema,
  subjectOf,
} from "@louver/contracts/audit/event";
import {
  AuditFilterSchema,
  auditPageSize,
  newestFirst,
} from "@louver/contracts/audit/filter";
import type { ProjectId } from "@louver/contracts/id";
import type { CurrentUser } from "@louver/rpc/current-user";
import { namedRecord } from "@louver/rpc/named-record";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { withoutNames } from "#dashboard/projects/audit-log/name-removal/removal.ts";
import { lena } from "#test/setup/kiosk.ts";

import type { HandlersOf } from "./calls.ts";

export type Entry = typeof AuditRecordSchema.Type;

const PageSchema = Schema.Struct({
  ...AuditFilterSchema.fields,
  before: Schema.optionalKey(AuditRecordIdSchema),
  from: Schema.optionalKey(AuditRecordIdSchema),
});

const idLength = 12;

/** The change with this `number`. A higher number is a later change, one minute after the other from the start of 1970. Lena did it, if you do not pass somebody else. */
export const entryOf = (
  number: number,
  event: typeof AuditEventSchema.Type,
  details: Partial<Pick<Entry, "actorId" | "actorName" | "createdAt">> = {}
) =>
  AuditRecordSchema.make({
    id: AuditRecordIdSchema.make(
      `019d0000-0000-7000-8000-${Str.padStart(String(number), idLength, "0")}`
    ),
    actorId: lena.id,
    actorName: lena.name,
    createdAt: DateTime.makeUnsafe(0).pipe(
      DateTime.add({ minutes: number }),
      DateTime.toDateUtc
    ),
    event,
    ...details,
  });

/** A log for `Start` with these entries. */
export const logOf = (entries: readonly Entry[]) => Ref.makeUnsafe(entries);

const isPicked = <A>(picked: readonly A[] | undefined, value: A | undefined) =>
  picked === undefined ||
  Arr.isReadonlyArrayEmpty(picked) ||
  Arr.some(picked, (one) => one === value);

const isOf = ({ event }: Entry, projectId: ProjectId | undefined) =>
  projectId === undefined ||
  ("projectId" in event && event.projectId === projectId);

const pageOf = (
  log: Ref.Ref<readonly Entry[]>,
  { actorIds, before, environmentIds, from, subjects }: typeof PageSchema.Type,
  projectId?: ProjectId
) =>
  Ref.get(log).pipe(
    Effect.map(
      Arr.filter((entry) => {
        const { actorId, event, id } = entry;

        const environmentId =
          "environmentId" in event ? event.environmentId : undefined;

        return Arr.every(
          [
            before === undefined || id < before,
            from === undefined || id <= from,
            isOf(entry, projectId),
            isPicked<string | null>(actorIds, actorId),
            isPicked(environmentIds, environmentId),
            isPicked(subjects, subjectOf(event)),
          ],
          Boolean
        );
      })
    ),
    Effect.map((entries) => Arr.sort(entries, newestFirst)),
    Effect.map(Arr.take(auditPageSize)),
    Effect.map((entries) =>
      from === undefined || entries[0]?.id === from ? entries : []
    )
  );

/** Takes the name of a person out of every entry, as an owner can after the removal, and adds that to the log. */
export const takeNameOut = (
  log: Ref.Ref<readonly Entry[]>,
  userId: typeof lena.id
) =>
  Ref.update(log, (entries) => [
    ...withoutNames(entries, [userId]),
    entryOf(
      entries.length + 1,
      AuditEventSchema.cases["user.nameRemoved"].make({ userId })
    ),
  ]);

const timesIn = (entries: readonly Entry[]) =>
  Arr.findLast(entries, ({ event }) =>
    Option.liftPredicate(event, AuditEventSchema.guards["auditLog.timesSet"])
  ).pipe(
    Option.match({
      onNone: () => defaultEntryTimes,
      onSome: ({ others, signIns }) => ({ others, signIns }),
    })
  );

/** The projects, environments, flags, segments and people that exist. */
export type Existing = Effect.Effect<
  Parameters<typeof namedRecord>[1],
  never,
  CurrentUser
>;

/** The handlers for the audit log, which read `log` at every request. Its entries have the names of what is `existing`. The last change of the times in it counts. */
export const logHandlers = (
  log: Ref.Ref<readonly Entry[]>,
  existing: Existing
) => {
  const named = Effect.fnUntraced(function* (
    page: typeof PageSchema.Type,
    projectId?: ProjectId
  ) {
    const now = yield* existing;
    const entries = yield* pageOf(log, page, projectId);

    return Arr.map(entries, (entry) => namedRecord(entry, now));
  });

  return {
    "auditLog.times": Effect.fnUntraced(function* (changed) {
      const now = yield* DateTime.now;
      const entries = yield* Ref.get(log);
      const saved = timesIn(entries);
      const { others, signIns } = { ...saved, ...changed };

      const old = Arr.countBy(entries, ({ createdAt, event }) => {
        const time = subjectOf(event) === "signIn" ? signIns : others;

        return (
          time !== "forever" &&
          createdAt <
            now.pipe(DateTime.subtractDuration(time), DateTime.toDateUtc)
        );
      });

      return { old, saved };
    }),
    "auditLog.setTimes": (changed) =>
      Ref.update(log, (entries) => {
        const before = timesIn(entries);
        const times = { ...before, ...changed };

        return Equal.equals(before, times)
          ? entries
          : [
              ...entries,
              entryOf(
                entries.length + 1,
                AuditEventSchema.cases["auditLog.timesSet"].make(times)
              ),
            ];
      }),
    "auditLog.ofInstallation": (page) => named(page),
    "auditLog.ofProject": ({ projectId, ...page }) => named(page, projectId),
  } satisfies HandlersOf<"auditLog">;
};
