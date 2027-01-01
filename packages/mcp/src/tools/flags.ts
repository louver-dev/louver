import type {
  ProjectFlagSchema,
  VariantInUse,
} from "@louver/contracts/flag/flag";
import { nobody } from "@louver/contracts/flag/maintainer";
import { onAndOff } from "@louver/contracts/flag/on-and-off";
import type { ProjectId } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import {
  NewDescriptionSchema,
  NewNameSchema,
  nameFromKey,
} from "@louver/contracts/new-text";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import * as McpServer from "effect/ai/McpServer";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { findByKey } from "#mcp/find-by-key.ts";
import { Refused, refuse } from "#mcp/refused.ts";
import { Version, requireVersion, versionOfFlag } from "#mcp/versions.ts";

import { FlagDetails, flag, project } from "./fields.ts";
import { creates, replaces } from "./hints.ts";

const details = {
  clientSide: Schema.Boolean.annotate({
    description:
      "True if browsers read the flag. They get its value, but never its rules. False if only servers read it.",
  }),
  defaultVariants: Schema.Struct({
    off: Schema.String.annotate({
      description: "The id of the variant while the flag is off.",
    }),
    on: Schema.String.annotate({
      description: "The id of the variant while the flag is on.",
    }),
  }).annotate({
    description:
      "What an environment serves until somebody saves a configuration for it.",
  }),
  description: NewDescriptionSchema.annotateKey({
    description: "What the flag controls, for the people who see it later.",
  }),
  maintainerId: Schema.NullOr(UserIdSchema).annotate({
    description:
      "The id of the user who looks after the flag, or null if nobody does. audit_log shows the ids of users who changed a flag.",
  }),
  name: NewNameSchema.annotateKey({ description: "The name that people see." }),
  tags: Schema.Array(Schema.String).annotate({
    description:
      'Words that group flags, for example ["checkout", "experiment"]: at most 20, each with 1 to 50 characters. To keep flags in the same group, use a tag that list_flags shows. It shows the 50 most used ones, and its search finds the others. The list replaces the tags that the flag has.',
  }),
  variants: Schema.NonEmptyArray(
    Schema.Struct({
      id: Schema.String.annotate({
        description:
          'The id that configurations refer to, for example "blue". It has the form of a key.',
      }),
      value: Schema.Json.annotate({
        description:
          "The value that the app gets. It can be any JSON with at most 32 levels of objects and arrays.",
      }),
    })
  ).annotate({
    description:
      'All values that the flag can have, for example [{"id": "blue", "value": "#0000ff"}, {"id": "red", "value": "#ff0000"}].',
  }),
};

const toolkit = Toolkit.make(
  Tool.make("create_flag", {
    description:
      'Creates a flag in a project. The flag is off in all environments until you call turn_flag. Without variants, it is a boolean flag: the variant "on" has the value true and the variant "off" has the value false. If you pass variants, also pass defaultVariants. This needs the role "editor".',
    failure: Refused,
    parameters: Schema.Struct({
      ...Struct.map(details, Schema.optionalKey),
      key: EntityKeySchema.annotate({
        description:
          'The key that the code of the app uses, for example "new-checkout": 1 to 128 letters, digits, dots, underscores or hyphens. Nobody can change it later.',
      }),
      project,
    }),
    success: FlagDetails,
  }).annotateMerge(creates),
  Tool.make("update_flag", {
    description:
      'Changes the name, the description, the tags, the maintainer, the variants or clientSide of a flag, in all environments at once. Fields that you leave out stay as they are. The fields variants and tags replace the whole list, so include what you want to keep. A variant that an environment still uses cannot be removed. To turn a flag on or off, use turn_flag. This needs the role "editor". Changes of variants, defaultVariants or clientSide need "admin" if an environment has adminsOnly.',
    failure: Refused,
    parameters: Schema.Struct({
      ...Struct.map(details, Schema.optionalKey),
      expectedVersion: Version.annotate({
        description:
          "The version of the flag itself from get_flag. If somebody changed the flag since then, nothing is saved.",
      }),
      flag,
      project,
    }),
    success: FlagDetails,
  }).annotateMerge(replaces),
  Tool.make("delete_flag", {
    description:
      'Deletes a flag, its configurations and their history in all environments. Nobody can undo this. Apps that still read the flag get the default value from their code. Ask the user before you call it. This needs the role "editor", or "admin" if an environment has adminsOnly.',
    failure: Refused,
    parameters: Schema.Struct({ flag, project }),
    success: Schema.Struct({ deleted: Schema.Literal(true) }),
  }).annotateMerge(replaces)
);

const withVersion = (found: typeof ProjectFlagSchema.Type) => ({
  ...found,
  version: versionOfFlag(found),
});

const handlers = toolkit.toLayer(
  Effect.gen(function* () {
    const environments = yield* Environments;
    const flags = yield* Flags;
    const { findFlag, findProject } = yield* findByKey;

    const refuseUsed = (
      ref: { readonly project: string; readonly projectId: ProjectId },
      { uses }: VariantInUse
    ) =>
      environments.list(ref.projectId).pipe(
        Effect.mapError(refuse(ref.project)),
        Effect.flatMap((all) => {
          const keys = new Map(Arr.map(all, ({ id, key }) => [id, key]));

          const places = Arr.map(
            uses,
            ({ environmentId, variant }) =>
              `"${variant}" in the environment "${keys.get(environmentId) ?? environmentId}"`
          );

          return new Refused({
            message: `Environments still use variants that you want to remove, so nothing was saved: ${Arr.join(places, ", ")}. Change their configurations with save_flag_config first, then call this tool again.`,
          });
        })
      );

    return toolkit.of({
      create_flag: Effect.fnUntraced(function* ({
        clientSide = false,
        defaultVariants = onAndOff.defaultVariants,
        description = NewDescriptionSchema.make(""),
        key,
        maintainerId = nobody,
        name = nameFromKey(key),
        project: projectKey,
        tags = [],
        variants = onAndOff.variants,
      }) {
        const { id: projectId } = yield* findProject(projectKey);

        return yield* flags
          .create({
            clientSide,
            defaultVariants,
            description,
            key,
            maintainerId,
            name,
            projectId,
            tags,
            variants,
          })
          .pipe(
            Effect.mapBoth({
              onFailure: refuse(projectKey),
              onSuccess: withVersion,
            })
          );
      }),

      update_flag: Effect.fnUntraced(function* (input) {
        const current = yield* findFlag(input);
        const { id: flagId, projectId, revision } = current;

        yield* requireVersion(input.expectedVersion, withVersion(current)).pipe(
          Effect.mapError(refuse(input.project))
        );

        return yield* flags
          .update({
            ...Struct.pick({ ...current, ...input }, Struct.keys(details)),
            expectedRevision: revision,
            flagId,
            projectId,
          })
          .pipe(
            Effect.map(withVersion),
            Effect.catchTag(
              "VariantInUse",
              (error) =>
                refuseUsed({ project: input.project, projectId }, error),
              Fn.flow(refuse(input.project), Effect.fail)
            )
          );
      }),

      delete_flag: Effect.fnUntraced(function* (keys) {
        const { id: flagId, projectId } = yield* findFlag(keys);

        yield* flags
          .delete({ flagId, projectId })
          .pipe(Effect.mapError(refuse(keys.project)));

        return { deleted: true as const };
      }),
    });
  })
);

export const flagTools = McpServer.toolkit(toolkit).pipe(
  Layer.provide(handlers)
);
