import type {
  AuditEventSchema,
  AuditRecordSchema,
} from "@louver/contracts/audit-event";
import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import type { ProjectSchema } from "@louver/contracts/project/project";
import type { OtherUserSchema } from "@louver/contracts/user/listed-user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Query from "effect/ui/Query";

import type { ListNames } from "./list-names.ts";

/** An entry of the log. */
export type AuditRecord = typeof AuditRecordSchema.Type;

/**
 * What the dashboard knows about a thing in an entry. The `name` of a deleted thing is its key, and
 * the `name` of a removed person is their last name in the entries, if the log has it. `key` is for a link, so a deleted thing and a person have none. A thing is
 * `unknown` until its list has loaded.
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

const ownId = (event: ProjectEvent) => {
  if ("flagId" in event) {
    return event.flagId;
  }

  if ("segmentId" in event) {
    return event.segmentId;
  }

  return "environmentId" in event ? event.environmentId : event.projectId;
};

const keysIn = (entries: readonly AuditRecord[]) =>
  new Map<string, EntityKey>(
    Arr.flatMap(entries, ({ event }) => [
      ...("key" in event ? [[ownId(event), event.key] as const] : []),
      ...("environmentKey" in event
        ? [[event.environmentId, event.environmentKey] as const]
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

/** Finds what each entry is about, with the current names. Pass the newest entry first, and the names of a project as they load. */
export const directoryOf = (options: {
  readonly entries: readonly AuditRecord[];
  readonly namesOf: (projectId: ProjectId) => Query.Result<typeof ListNames>;
  readonly people: AsyncResult.AsyncResult<
    readonly (typeof OtherUserSchema.Type)[],
    unknown
  >;
  readonly projects: readonly (typeof ProjectSchema.Type)[];
}) => {
  const { entries, namesOf, people, projects } = options;
  const keys = keysIn(entries);
  const lastNames = lastNamesIn(entries);

  const missing = (id: string, state: "gone" | "unknown") =>
    found(state, Option.fromUndefinedOr(keys.get(id)));

  const projectAt = (id: ProjectId) =>
    Arr.findFirst(projects, (one) => one.id === id).pipe(
      Option.match({ onNone: () => missing(id, "gone"), onSome: existing })
    );

  const thingAt = (
    projectId: ProjectId,
    list: "environments" | "flags" | "segments",
    id: string
  ) => {
    if (projectAt(projectId).state === "gone") {
      return missing(id, "gone");
    }

    const names = namesOf(projectId);
    const isLoaded = AsyncResult.isSuccess(names) && !names.waiting;

    return AsyncResult.value(names).pipe(
      Option.flatMap(({ [list]: things }) =>
        Arr.findFirst<(typeof things)[number]>(things, (one) => one.id === id)
      ),
      Option.match({
        onNone: () => missing(id, isLoaded ? "gone" : "unknown"),
        onSome: existing,
      })
    );
  };

  const personAt = (id: string) => {
    const lastName = Option.fromUndefinedOr(lastNames.get(id));

    return AsyncResult.value(people).pipe(
      Option.map(Arr.findFirst((one) => one.id === id)),
      Option.match({
        onNone: () => found("unknown", lastName),
        onSome: Option.match({
          onNone: () => found("gone", lastName),
          onSome: ({ name }) => found("here", Option.some(name)),
        }),
      })
    );
  };

  return ({ actorId, event }: AuditRecord) => ({
    actor: actorId === null ? nothing : personAt(actorId),
    environment:
      "environmentId" in event
        ? thingAt(event.projectId, "environments", event.environmentId)
        : nothing,
    flag:
      "flagId" in event
        ? thingAt(event.projectId, "flags", event.flagId)
        : nothing,
    project: "projectId" in event ? projectAt(event.projectId) : nothing,
    segment:
      "segmentId" in event
        ? thingAt(event.projectId, "segments", event.segmentId)
        : nothing,
    user: "userId" in event ? personAt(event.userId) : nothing,
  });
};

export type Directory = ReturnType<typeof directoryOf>;

export type Things = ReturnType<Directory>;
