import type {
  ProjectFlagSchema,
  VariantInUse,
} from "@louver/contracts/flag/flag";
import { nobody } from "@louver/contracts/flag/maintainer";
import type { ProjectId } from "@louver/contracts/id";
import { nameFromKey } from "@louver/contracts/new-text";
import { UserId } from "@louver/effect/id";
import { Management } from "@louver/effect/management";
import { Description, Key, Name } from "@louver/effect/text";
import * as McpServer from "effect/ai/McpServer";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { findByKeyIn } from "../find-by-key.ts";
import { Refused, refuse } from "../refused.ts";
import { Version, requireVersion, versionOfFlag } from "../versions.ts";
import { FlagDetails, flag, project } from "./fields.ts";
import { creates, reads, replaces } from "./hints.ts";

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
  description: Description.annotateKey({
    description: "What the flag controls, for the people who see it later.",
  }),
  maintainerId: Schema.NullOr(UserId).annotate({
    description:
      "The id of the user who looks after the flag, or null if nobody does. flag_history shows the ids of users who changed a flag.",
  }),
  name: Name.annotateKey({ description: "The name that people see." }),
  tags: Schema.Array(Schema.String).annotate({
    description:
      'Words that group flags, for example ["checkout", "experiment"]: at most 20, each with 1 to 50 characters. To keep flags in the same group, use the tags that list_flags shows. The list replaces the tags that the flag has.',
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

const booleanVariants = [
  { id: "on", value: true },
  { id: "off", value: false },
] as const;

const toolkit = Toolkit.make(
  Tool.make("list_flags", {
    description:
      "Lists all flags of a project, each with the environments in which it is on. Use it to find the key of a flag. To see who gets which variant, call get_flag.",
    failure: Refused,
    parameters: Schema.Struct({ project }),
    success: Schema.Struct({
      flags: Schema.Array(
        Schema.Struct({
          ...FlagDetails.fields,
          onIn: Schema.Array(Key).annotate({
            description:
              "The keys of the environments in which the flag is on. It is off in all others.",
          }),
        })
      ),
    }),
  }).annotateMerge(reads),
  Tool.make("create_flag", {
    description:
      'Creates a flag in a project. The flag is off in all environments until you call turn_flag. Without variants, it is a boolean flag: the variant "on" has the value true and the variant "off" has the value false. If you pass variants, also pass defaultVariants. This needs the role "editor".',
    failure: Refused,
    parameters: Schema.Struct({
      ...Struct.map(details, Schema.optionalKey),
      key: Key.annotate({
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
          "The version of the flag itself from get_flag or list_flags. If somebody changed the flag since then, nothing is saved.",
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
    const management = yield* Management;
    const { environments, flags } = management;
    const { findFlag, findProject } = findByKeyIn(management);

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
      list_flags: Effect.fnUntraced(function* (keys) {
        const { id: projectId } = yield* findProject(keys.project);

        const { known, overview } = yield* Effect.all(
          {
            overview: flags.overview(projectId),
            known: environments.list(projectId),
          },
          { concurrency: 1 }
        ).pipe(Effect.mapError(refuse(keys.project)));

        return {
          flags: Arr.map(overview, ({ environments: places, ...found }) => {
            const on = new Set(
              Arr.flatMap(places, (place) =>
                place.on ? [place.environmentId] : []
              )
            );

            return {
              ...withVersion(found),
              onIn: Arr.flatMap(known, ({ id, key }) =>
                on.has(id) ? [key] : []
              ),
            };
          }),
        };
      }),

      create_flag: Effect.fnUntraced(function* ({
        clientSide = false,
        defaultVariants = { off: "off", on: "on" },
        description = Description.make(""),
        key,
        maintainerId = nobody,
        name = nameFromKey(key),
        project: projectKey,
        tags = [],
        variants = booleanVariants,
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

/** @stability unstable */
export const flagTools = McpServer.toolkit(toolkit).pipe(
  Layer.provide(handlers)
);
