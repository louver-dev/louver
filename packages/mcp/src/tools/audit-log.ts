import {
  AuditRecordIdSchema,
  AuditRecordSchema,
} from "@louver/contracts/audit-event";
import { AuditFilterSchema } from "@louver/contracts/audit-filter";
import { MemberSchema } from "@louver/contracts/project/member";
import { SdkKeySchema } from "@louver/contracts/sdk/key";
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

import { findByKeyIn } from "../find-by-key.ts";
import { Refused, refuse } from "../refused.ts";
import { environment, project } from "./fields.ts";
import { reads } from "./hints.ts";

const Entry = Schema.Struct({
  ...Struct.pick(AuditRecordSchema.fields, ["id", "createdAt", "actorId"]),
  type: Schema.String.annotate({
    description:
      'What happened, for example "flag.updated", "flagConfig.saved" or "member.set".',
  }),
  key: Schema.optionalKey(Key).annotateKey({
    description:
      "The key of the project, environment, flag or segment that changed. It can be deleted by now.",
  }),
  environment: Schema.optionalKey(Key).annotateKey({
    description:
      "The key of the environment in which something changed. It is missing if the environment does not exist any more.",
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

const toolkit = Toolkit.make(
  Tool.make("audit_log", {
    description:
      "Lists who changed what in a project, the newest first, at most 50 per call: flags, segments, environments, members, SDK keys and the project itself, also those that are deleted by now. Each entry has the time and the id of the user. An entry must match all filters that you pass, and one value of a filter is enough. To see what somebody saved, call flag_history or segment_history. The list is empty if the app does not record changes.",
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
      subjects: AuditFilterSchema.fields.subjects.annotateKey({
        description:
          'Returns only changes of these things. The configuration of a flag counts as "flag", and who is in a segment as "segment".',
      }),
      project,
    }),
    success: Schema.Struct({ entries: Schema.Array(Entry) }),
  }).annotateMerge(reads)
);

const handlers = toolkit.toLayer(
  Effect.gen(function* () {
    const management = yield* Management;
    const { auditLog, environments } = management;
    const { findEnvironment, findProject } = findByKeyIn(management);

    return toolkit.of({
      audit_log: Effect.fnUntraced(function* ({
        environments: environmentKeys = [],
        project: projectKey,
        ...page
      }) {
        const { id: projectId } = yield* findProject(projectKey);

        const chosen = yield* Effect.forEach(
          environmentKeys,
          (key) =>
            findEnvironment(projectId, {
              environment: key,
              project: projectKey,
            }),
          { concurrency: "unbounded" }
        );

        const { known, records } = yield* Effect.all(
          {
            known: environments.list(projectId),
            records: auditLog.ofProject({
              ...page,
              environmentIds: Arr.map(chosen, ({ id }) => id),
              projectId,
            }),
          },
          { concurrency: "unbounded" }
        ).pipe(Effect.mapError(refuse(projectKey)));

        const keys = Record.fromIterableWith(known, ({ id, key }) => [id, key]);

        return {
          entries: Arr.map(records, ({ event, ...record }) => {
            const entry = { ...event, ...record, type: event._tag };

            const key =
              "environmentId" in event ? keys[event.environmentId] : undefined;

            return key === undefined ? entry : { ...entry, environment: key };
          }),
        };
      }),
    });
  })
);

/** @stability unstable */
export const auditLogTools = McpServer.toolkit(toolkit).pipe(
  Layer.provide(handlers)
);
