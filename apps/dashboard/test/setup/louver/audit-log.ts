import {
  AuditRecordIdSchema,
  AuditRecordSchema,
  subjectOf,
} from "@louver/contracts/audit-event";
import type { AuditEventSchema } from "@louver/contracts/audit-event";
import {
  AuditFilterSchema,
  auditPageSize,
} from "@louver/contracts/audit-filter";
import { ProjectIdSchema } from "@louver/contracts/id";
import type { ProjectId } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Order from "effect/Order";
import * as Ref from "effect/Ref";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { lena } from "../kiosk.ts";

export type Entry = typeof AuditRecordSchema.Type;

const PageSchema = Schema.Struct({
  ...AuditFilterSchema.fields,
  before: Schema.optionalKey(AuditRecordIdSchema),
});

const success = Schema.Array(AuditRecordSchema);

export const logCalls = RpcGroup.make(
  Rpc.make("auditLog.ofInstallation", { payload: PageSchema.fields, success }),
  Rpc.make("auditLog.ofProject", {
    payload: { ...PageSchema.fields, projectId: ProjectIdSchema },
    success,
  })
);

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

const newestFirst = Order.mapInput(
  Order.flip(Order.String),
  ({ id }: Entry) => id
);

const pageOf = (
  log: Ref.Ref<readonly Entry[]>,
  { actorIds, before, environmentIds, subjects }: typeof PageSchema.Type,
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
    Effect.map(Arr.take(auditPageSize))
  );

/** The handlers for the audit log, which read `log` at every request. */
export const logHandlers = (log: Ref.Ref<readonly Entry[]>) =>
  logCalls.toLayer({
    "auditLog.ofInstallation": (page) => pageOf(log, page),
    "auditLog.ofProject": ({ projectId, ...page }) =>
      pageOf(log, page, projectId),
  });
