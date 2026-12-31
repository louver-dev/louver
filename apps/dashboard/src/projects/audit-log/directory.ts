import type { AuditEventSchema } from "@louver/contracts/audit/event";
import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import type { ProjectSchema } from "@louver/contracts/project/project";
import { peopleInRecord, thingsIn } from "@louver/rpc/named-record";
import type { NamedRecordSchema } from "@louver/rpc/named-record";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";

/** An entry of the log. */
export type AuditRecord = typeof NamedRecordSchema.Type;

/**
 * What the dashboard knows about a thing in an entry. The `name` of a deleted thing is its key, and
 * the `name` of a removed person is their last name in the entries, if the log has it. `key` is for
 * a link, so a deleted thing and a person have none. Something that the entry does not have is
 * `unknown`.
 */
export interface Found {
  readonly key: Option.Option<EntityKey>;
  readonly name: Option.Option<string>;
  readonly state: "gone" | "here" | "unknown";
}

const found = (
  state: Found["state"],
  name: Found["name"],
  key: Found["key"] = Option.none()
) => {
  const thing: Found = { key, name, state };

  return thing;
};

const nothing = found("unknown", Option.none());

const existing = (thing: { readonly key: EntityKey; readonly name: string }) =>
  found("here", Option.some(thing.name), Option.some(thing.key));

type ProjectEvent = Extract<
  typeof AuditEventSchema.Type,
  { readonly projectId: ProjectId }
>;

type Kind = keyof ReturnType<typeof thingsIn> | "project";

const thingKey = (kind: Kind, projectId: ProjectId, id: string) =>
  `${kind} ${projectId} ${id}`;

const ownPlace = (event: ProjectEvent) => {
  const { projectId } = event;

  if ("flagId" in event) {
    return thingKey("flag", projectId, event.flagId);
  }

  if ("segmentId" in event) {
    return thingKey("segment", projectId, event.segmentId);
  }

  return "environmentId" in event
    ? thingKey("environment", projectId, event.environmentId)
    : thingKey("project", projectId, projectId);
};

const keysIn = (entries: readonly AuditRecord[]) =>
  new Map<string, EntityKey>(
    Arr.flatMap(entries, ({ event }) => [
      ...("key" in event ? [[ownPlace(event), event.key] as const] : []),
      ...("environmentKey" in event
        ? [
            [
              thingKey("environment", event.projectId, event.environmentId),
              event.environmentKey,
            ] as const,
          ]
        : []),
    ])
  );

const lastNamesIn = (entries: readonly AuditRecord[]) =>
  new Map<string, string>(
    Arr.flatMap(Arr.reverse(entries), ({ actorId, actorName, event }) => [
      ...(actorId === null || actorName === null
        ? []
        : [[actorId, actorName] as const]),
      ...("userName" in event ? [[event.userId, event.userName] as const] : []),
    ])
  );

const namesIn = (entries: readonly AuditRecord[]) =>
  new Map<string, string | undefined>(
    Arr.flatMap(entries, (entry) => {
      const { actor, user } = peopleInRecord(entry);

      return Arr.flatMap(
        [
          [actor, entry.names.actor],
          [user, entry.names.user],
        ] as const,
        ([id, name]) => (id === undefined ? [] : [[id, name] as const])
      );
    })
  );

const thingsOf = (entry: AuditRecord) => {
  const { event, names } = entry;

  return "projectId" in event
    ? Arr.flatMap(Rec.toEntries(thingsIn(entry)), ([kind, id]) =>
        id === undefined
          ? []
          : [[thingKey(kind, event.projectId, id), names[kind]] as const]
      )
    : [];
};

/**
 * Finds what each entry is about, with the current names. Pass the newest entry first. Older entries
 * load later, so if two entries have different names for the same thing, the name in the older one
 * counts.
 */
export const directoryOf = (options: {
  readonly entries: readonly AuditRecord[];
  readonly projects: readonly (typeof ProjectSchema.Type)[];
}) => {
  const { entries, projects } = options;
  const keys = keysIn(entries);
  const lastNames = lastNamesIn(entries);
  const names = namesIn(entries);

  const things = new Map<string, AuditRecord["names"]["flag"]>(
    Arr.flatMap(entries, (entry) => thingsOf(entry))
  );

  const missing = (place: string) =>
    found("gone", Option.fromUndefinedOr(keys.get(place)));

  const projectAt = (id: ProjectId) =>
    Arr.findFirst(projects, (one) => one.id === id).pipe(
      Option.match({
        onNone: () => missing(thingKey("project", id, id)),
        onSome: existing,
      })
    );

  const thingAt = (kind: Kind, projectId: ProjectId, id: string) => {
    const place = thingKey(kind, projectId, id);
    const thing = things.get(place);

    return thing === undefined || projectAt(projectId).state === "gone"
      ? missing(place)
      : existing(thing);
  };

  const personAt = (id: string) =>
    Option.fromUndefinedOr(names.get(id)).pipe(
      Option.match({
        onNone: () => found("gone", Option.fromUndefinedOr(lastNames.get(id))),
        onSome: (name) => found("here", Option.some(name)),
      })
    );

  return ({ actorId, event }: AuditRecord) => ({
    actor: actorId === null ? nothing : personAt(actorId),
    environment:
      "environmentId" in event
        ? thingAt("environment", event.projectId, event.environmentId)
        : nothing,
    flag:
      "flagId" in event
        ? thingAt("flag", event.projectId, event.flagId)
        : nothing,
    project: "projectId" in event ? projectAt(event.projectId) : nothing,
    segment:
      "segmentId" in event
        ? thingAt("segment", event.projectId, event.segmentId)
        : nothing,
    user: "userId" in event ? personAt(event.userId) : nothing,
  });
};

export type Directory = ReturnType<typeof directoryOf>;

export type Things = ReturnType<Directory>;
