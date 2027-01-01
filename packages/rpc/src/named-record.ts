import { AuditRecordSchema } from "@louver/contracts/audit/event";
import type { ProjectId } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import type { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

const NamedSchema = Schema.Struct({
  key: EntityKeySchema,
  name: NameSchema,
});

/** An entry of the audit log with the names of today: of its project, environment, flag and segment, of the `actor` who made the change, and of the `user` that it is about. What somebody deleted has none. */
export const NamedRecordSchema = Schema.Struct({
  ...AuditRecordSchema.fields,
  names: Schema.Struct({
    actor: Schema.optionalKey(Schema.String),
    environment: Schema.optionalKey(NamedSchema),
    flag: Schema.optionalKey(NamedSchema),
    project: Schema.optionalKey(NamedSchema),
    segment: Schema.optionalKey(NamedSchema),
    user: Schema.optionalKey(Schema.String),
  }),
});

/** The ids of the project, environment, flag and segment that an entry is about. */
export const thingsIn = ({ event }: typeof AuditRecordSchema.Type) => ({
  environment: "environmentId" in event ? event.environmentId : undefined,
  flag: "flagId" in event ? event.flagId : undefined,
  project: "projectId" in event ? event.projectId : undefined,
  segment: "segmentId" in event ? event.segmentId : undefined,
});

/** The ids of the person who made the change of an entry, and of the user that it is about. */
export const peopleInRecord = ({
  actorId,
  event,
}: typeof AuditRecordSchema.Type) => ({
  actor: actorId ?? undefined,
  user: "userId" in event ? event.userId : undefined,
});

/** Something that exists now, and the project that it is in. A project is in itself. */
export type ExistingThing = typeof NamedSchema.Type & {
  readonly id: string;
  readonly projectId: ProjectId;
};

/** Adds the names to an entry. `existing` has the projects, environments, flags, segments and `people` that still exist. Things of another project than that of the entry do not count. */
export const namedRecord = (
  record: typeof AuditRecordSchema.Type,
  existing: Readonly<
    Record<keyof ReturnType<typeof thingsIn>, readonly ExistingThing[]>
  > & { readonly people: typeof MentionedPeopleSchema.Type }
) => {
  const { event } = record;
  const projectId = "projectId" in event ? event.projectId : undefined;

  return NamedRecordSchema.make({
    ...record,
    names: {
      ...Rec.filterMap(thingsIn(record), (id, kind) =>
        Result.fromOption(
          Arr.findFirst(
            existing[kind],
            (thing) => thing.id === id && thing.projectId === projectId
          ),
          () => id
        )
      ),
      ...Rec.filterMap(peopleInRecord(record), (id) =>
        Arr.findFirst(existing.people, (person) => person.id === id).pipe(
          Option.map(({ name }) => name),
          Result.fromOption(() => id)
        )
      ),
    },
  });
};
