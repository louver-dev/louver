import { AuditRecordSchema } from "@louver/contracts/audit/event";
import type { ProjectId } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Rec from "effect/Record";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

const NamedSchema = Schema.Struct({
  key: EntityKeySchema,
  name: NameSchema,
});

/** An entry of the audit log with the names of its environment, flag and segment. What somebody deleted has none. */
export const NamedRecordSchema = Schema.Struct({
  ...AuditRecordSchema.fields,
  names: Schema.Struct({
    environment: Schema.optionalKey(NamedSchema),
    flag: Schema.optionalKey(NamedSchema),
    segment: Schema.optionalKey(NamedSchema),
  }),
});

/** The ids of the environment, flag and segment that an entry is about. */
export const thingsIn = ({ event }: typeof AuditRecordSchema.Type) => ({
  environment: "environmentId" in event ? event.environmentId : undefined,
  flag: "flagId" in event ? event.flagId : undefined,
  segment: "segmentId" in event ? event.segmentId : undefined,
});

/** Something that exists now, and the project that it is in. */
export type ExistingThing = typeof NamedSchema.Type & {
  readonly id: string;
  readonly projectId: ProjectId;
};

/** Adds the names to an entry. `existing` has the environments, flags and segments that still exist. Those of another project than that of the entry do not count. */
export const namedRecord = (
  record: typeof AuditRecordSchema.Type,
  existing: Readonly<
    Record<keyof ReturnType<typeof thingsIn>, readonly ExistingThing[]>
  >
) => {
  const { event } = record;
  const projectId = "projectId" in event ? event.projectId : undefined;

  return NamedRecordSchema.make({
    ...record,
    names: Rec.filterMap(thingsIn(record), (id, kind) =>
      Result.fromOption(
        Arr.findFirst(
          existing[kind],
          (thing) => thing.id === id && thing.projectId === projectId
        ),
        () => id
      )
    ),
  });
};
