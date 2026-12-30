import {
  AuditRecordIdSchema,
  AuditRecordSchema,
  subjectOf,
} from "@louver/contracts/audit-event";
import type { AuditEventSchema } from "@louver/contracts/audit-event";
import { AuditFilterSchema } from "@louver/contracts/audit-filter";
import { EnvironmentIdSchema, FlagIdSchema } from "@louver/contracts/id";
import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import { MemberSchema } from "@louver/contracts/project/member";
import { SdkKeySchema } from "@louver/contracts/sdk/key";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { Management } from "@louver/effect/management";
import { Key } from "@louver/effect/text";
import * as McpServer from "effect/ai/McpServer";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { findByKeyIn } from "#mcp/find-by-key.ts";
import { Refused, refuse } from "#mcp/refused.ts";

import { environment, flag, project } from "./fields.ts";
import { reads } from "./hints.ts";

const Entry = Schema.Struct({
  ...Struct.pick(AuditRecordSchema.fields, ["id", "createdAt", "actorId"]),
  actorName: Schema.optionalKey(Schema.String).annotateKey({
    description:
      "The name that the user with actorId had at that time. The user can be removed by now.",
  }),
  type: Schema.String.annotate({
    description:
      'What happened, for example "flag.updated", "flagConfig.saved" or "member.set".',
  }),
  key: Schema.optionalKey(Key).annotateKey({
    description:
      "The key of the project, environment, flag or segment that changed. It can be deleted by now.",
  }),
  flagId: Schema.optionalKey(FlagIdSchema).annotateKey({
    description:
      "The id of the flag that changed. It stands here instead of the key if the flag is deleted and the entry is too old to have a key.",
  }),
  segmentId: Schema.optionalKey(SegmentIdSchema).annotateKey({
    description: "The same as flagId, for a segment.",
  }),
  environment: Schema.optionalKey(Key).annotateKey({
    description: "The key of the environment in which something changed.",
  }),
  environmentId: Schema.optionalKey(EnvironmentIdSchema).annotateKey({
    description:
      "The id of the environment. It stands here instead of the key if the environment is deleted and the entry is too old to have a key.",
  }),
  userName: Schema.optionalKey(Schema.String).annotateKey({
    description: "The name that the user with userId had at that time.",
  }),
  ...Struct.map(
    {
      ...Struct.pick(MemberSchema.fields, ["userId", "role"]),
      ...Struct.pick(SdkKeySchema.fields, ["kind", "lastCharacters"]),
      adminsOnly: Schema.Boolean,
      revision: Schema.Natural,
    },
    Schema.optionalKey
  ),
});

type Event = typeof AuditEventSchema.Type;

type Details = Omit<
  typeof Entry.Type,
  "actorId" | "actorName" | "createdAt" | "id" | "type"
> &
  Pick<Event, "_tag"> & { readonly projectId?: ProjectId };

const needsKey = (event: Event) =>
  !("key" in event) && ("flagId" in event || "segmentId" in event);

const entryIn = (keys: Readonly<Record<string, EntityKey>>) => {
  const named = <O extends object>(id: string, otherwise: O) => {
    const key = keys[id];

    return key === undefined ? otherwise : { key };
  };

  const placeIn = (event: Event) => {
    if (!("environmentId" in event)) {
      return {};
    }

    const { environmentId } = event;

    const place =
      keys[environmentId] ??
      ("environmentKey" in event ? event.environmentKey : undefined);

    return place === undefined ? { environmentId } : { environment: place };
  };

  const subjectIn = (event: Event) => {
    if ("key" in event) {
      return { key: event.key };
    }

    if ("flagId" in event) {
      return named(event.flagId, { flagId: event.flagId });
    }

    if ("segmentId" in event) {
      return named(event.segmentId, { segmentId: event.segmentId });
    }

    const subject = subjectOf(event);

    if (subject === "environment" && "environmentId" in event) {
      return named(event.environmentId, {});
    }

    return subject === "project" && "projectId" in event
      ? named(event.projectId, {})
      : {};
  };

  return ({ actorName, event, ...record }: typeof AuditRecordSchema.Type) => {
    const { _tag, environmentId, flagId, segmentId, ...details }: Details =
      event;

    const actor = actorName === null ? {} : { actorName };

    return {
      ...details,
      ...record,
      ...actor,
      ...placeIn(event),
      ...subjectIn(event),
      type: _tag,
    };
  };
};

const withoutEntries =
  "No entry fits. This does not mean that nobody changed anything, because an app can run without this log. flag_history and segment_history still show who saved a configuration.";

const toolkit = Toolkit.make(
  Tool.make("audit_log", {
    description:
      "Lists who changed what in a project, the newest first, at most 50 per call: flags, segments, environments, members, SDK keys and the project itself, also those that are deleted by now. Each entry has the time and the id of the user, and also the name if the app knows it. An entry must match all filters that you pass, and one value of a filter is enough. To find out who created or changed one flag, pass flag instead of reading page after page. To see what somebody saved, call flag_history or segment_history. If the list is empty, read note.",
    failure: Refused,
    parameters: Schema.Struct({
      actorIds: AuditFilterSchema.fields.actorIds.annotateKey({
        description: "Returns only changes by these users.",
      }),
      before: Schema.optionalKey(AuditRecordIdSchema).annotateKey({
        description:
          "Returns only older entries. Pass the id of the last entry that you have, with the same filters.",
      }),
      environments: Schema.Array(environment)
        .pipe(Schema.optionalKey)
        .annotateKey({
          description:
            "Returns only changes in these environments. Changes that belong to no environment, such as a new name of a flag, are then left out.",
        }),
      flag: Schema.optionalKey(flag).annotateKey({
        description:
          'Returns only changes of the flag with this key, in all environments. "flag.updated" means a new name, description, tags, variants or other details, and the log does not say which. The flag must still exist, and entries of a deleted flag that had the same key are left out. For a deleted flag, leave this out, pass "flag" in subjects, and look for its key in the entries.',
      }),
      subjects: AuditFilterSchema.fields.subjects.annotateKey({
        description:
          'Returns only changes of these things. The configuration of a flag counts as "flag", and who is in a segment as "segment".',
      }),
      project,
    }),
    success: Schema.Struct({
      note: Schema.optionalKey(Schema.String).annotateKey({
        description: "What it means that no entry fits.",
      }),
      entries: Schema.Array(Entry),
    }),
  }).annotateMerge(reads)
);

const handlers = toolkit.toLayer(
  Effect.gen(function* () {
    const management = yield* Management;
    const { auditLog, environments, flags, segments } = management;
    const { findEnvironment, findFlag, findProject } = findByKeyIn(management);

    return toolkit.of({
      audit_log: Effect.fnUntraced(function* ({
        environments: environmentKeys = [],
        flag: flagKey,
        project: projectKey,
        ...page
      }) {
        const shown = yield* findProject(projectKey);
        const { id: projectId } = shown;

        const chosen = yield* Effect.forEach(
          environmentKeys,
          (key) =>
            findEnvironment(projectId, {
              environment: key,
              project: projectKey,
            }),
          { concurrency: "unbounded" }
        );

        const ofFlag =
          flagKey === undefined
            ? {}
            : yield* findFlag({ flag: flagKey, project: projectKey }).pipe(
                Effect.map(({ id }) => ({ flagIds: [id] }))
              );

        const { known, records } = yield* Effect.all(
          {
            known: environments.list(projectId),
            records: auditLog.ofProject({
              ...page,
              ...ofFlag,
              environmentIds: Arr.map(chosen, ({ id }) => id),
              projectId,
            }),
          },
          { concurrency: "unbounded" }
        ).pipe(Effect.mapError(refuse(projectKey)));

        const old = Arr.some(records, ({ event }) => needsKey(event))
          ? yield* Effect.all(
              [flags.list(projectId), segments.list(projectId)],
              { concurrency: "unbounded" }
            ).pipe(Effect.mapError(refuse(projectKey)))
          : [];

        const keys = Record.fromIterableWith(
          [shown, ...known, ...Arr.flatten(old)],
          ({ id, key }) => [id, key]
        );

        const entries = Arr.map(records, entryIn(keys));

        return page.before === undefined && entries.length === 0
          ? { note: withoutEntries, entries }
          : { entries };
      }),
    });
  })
);

/** @stability unstable */
export const auditLogTools = McpServer.toolkit(toolkit).pipe(
  Layer.provide(handlers)
);
