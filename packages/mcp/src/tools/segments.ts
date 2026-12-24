import type { ProjectId } from "@louver/contracts/id";
import { CurrentSegmentConfigSchema } from "@louver/contracts/segment/config";
import type { SegmentConfigRefSchema } from "@louver/contracts/segment/config";
import type { SegmentInUse } from "@louver/contracts/segment/segment";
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

import { findByKeyIn } from "../find-by-key.ts";
import { Refused, refuse } from "../refused.ts";
import { Version, requireVersion, versionOfSegment } from "../versions.ts";
import { withEnvironmentsIn } from "../with-environments.ts";
import { SegmentConfig } from "./config.ts";
import { environment, project, segment } from "./fields.ts";
import { creates, reads, replaces } from "./hints.ts";

const SegmentDetails = Schema.Struct({
  key: Key,
  name: Name,
  description: Description,
});

const toolkit = Toolkit.make(
  Tool.make("list_segments", {
    description:
      "Lists the segments of a project. A segment is a group of users that the rules of many flags can use, for example beta testers.",
    failure: Refused,
    parameters: Schema.Struct({ project }),
    success: Schema.Struct({ segments: Schema.Array(SegmentDetails) }),
  }).annotateMerge(reads),
  Tool.make("get_segment", {
    description:
      "Shows who is in a segment. Each environment has its own members and its own version. Pass the version of an environment to save_segment.",
    failure: Refused,
    parameters: Schema.Struct({ project, segment }),
    success: Schema.Struct({
      ...SegmentDetails.fields,
      environments: Schema.Array(
        Schema.Struct({
          config: CurrentSegmentConfigSchema.fields.config,
          environment: Key,
          version: Version,
        })
      ),
    }),
  }).annotateMerge(reads),
  Tool.make("create_segment", {
    description:
      'Creates a segment in a project. Nobody is in it until you call save_segment. To use it, add a condition of the type "segment" to a rule with save_flag_config. This needs the role "editor".',
    failure: Refused,
    parameters: Schema.Struct({
      description: Schema.optionalKey(Description).annotateKey({
        description: "Who belongs to the segment, for the people who see it.",
      }),
      key: Key.annotate({
        description:
          'The key that rules use, for example "beta-testers": 1 to 128 letters, digits, dots, underscores or hyphens. Nobody can change it later.',
      }),
      name: Schema.optionalKey(Name).annotateKey({
        description: "The name that people see. Defaults to the key.",
      }),
      project,
    }),
    success: SegmentDetails,
  }).annotateMerge(creates),
  Tool.make("save_segment", {
    description:
      'Replaces who is in a segment in one environment. All flags that use the segment change within seconds. First read the segment with get_segment, change only what you need, and pass all of it. This needs the role "editor", or "admin" if the environment has adminsOnly.',
    failure: Refused,
    parameters: Schema.Struct({
      config: SegmentConfig,
      expectedVersion: Version.annotate({
        description:
          "The version of this environment from get_segment. If the segment changed since then, nothing is saved.",
      }),
      environment,
      project,
      segment,
    }),
    success: Schema.Struct({ version: Version }),
  }).annotateMerge(replaces),
  Tool.make("delete_segment", {
    description:
      'Deletes a segment and its history in all environments. Nobody can undo this. A segment that a flag still uses cannot be deleted. Ask the user before you call it. This needs the role "editor", or "admin" if an environment has adminsOnly.',
    failure: Refused,
    parameters: Schema.Struct({ project, segment }),
    success: Schema.Struct({ deleted: Schema.Literal(true) }),
  }).annotateMerge(replaces)
);

const handlers = toolkit.toLayer(
  Effect.gen(function* () {
    const management = yield* Management;
    const { environments, flags, segments } = management;

    const { findEnvironment, findProject, findSegment } =
      findByKeyIn(management);

    const withEnvironments = withEnvironmentsIn(environments);

    const read = Effect.fnUntraced(function* (
      ref: typeof SegmentConfigRefSchema.Type
    ) {
      const current = yield* segments.getConfig(ref);

      return { ...current, version: versionOfSegment(ref, current) };
    });

    const refuseUsed = Effect.fnUntraced(function* (
      ref: { readonly project: string; readonly projectId: ProjectId },
      { uses }: SegmentInUse
    ) {
      const [ofEnvironments, ofFlags] = yield* Effect.all(
        [environments.list(ref.projectId), flags.list(ref.projectId)],
        { concurrency: "unbounded" }
      ).pipe(Effect.mapError(refuse(ref.project)));

      const keys = new Map<string, string>(
        Arr.map([...ofEnvironments, ...ofFlags], ({ id, key }) => [id, key])
      );

      const places = Arr.map(
        uses,
        ({ environmentId, flagId }) =>
          `"${keys.get(flagId) ?? flagId}" in the environment "${keys.get(environmentId) ?? environmentId}"`
      );

      return yield* new Refused({
        message: `Flags still use the segment, so nothing was deleted: ${Arr.join(places, ", ")}. Remove it from their rules with save_flag_config first, then call this tool again.`,
      });
    });

    return toolkit.of({
      list_segments: Effect.fnUntraced(function* (keys) {
        const { id } = yield* findProject(keys.project);

        const all = yield* segments
          .list(id)
          .pipe(Effect.mapError(refuse(keys.project)));

        return { segments: all };
      }),

      get_segment: Effect.fnUntraced(function* (keys) {
        const found = yield* findSegment(keys);

        return yield* withEnvironments(keys.project, found, (ref) =>
          read({ ...ref, segmentId: found.id })
        );
      }),

      create_segment: Effect.fnUntraced(function* ({
        description = Description.make(""),
        key,
        name = Name.make(key),
        project: projectKey,
      }) {
        const { id: projectId } = yield* findProject(projectKey);

        return yield* segments
          .create({ description, key, name, projectId })
          .pipe(Effect.mapError(refuse(projectKey)));
      }),

      save_segment: Effect.fnUntraced(function* ({
        config,
        expectedVersion,
        ...keys
      }) {
        const { id: segmentId, projectId } = yield* findSegment(keys);
        const { id: environmentId } = yield* findEnvironment(projectId, keys);
        const ref = { environmentId, projectId, segmentId };

        const saved = yield* read(ref).pipe(
          Effect.tap((current) => requireVersion(expectedVersion, current)),
          Effect.flatMap(({ revision }) =>
            segments.saveConfig({ ...ref, config, expectedRevision: revision })
          ),
          Effect.mapError(refuse(keys.project))
        );

        return { version: versionOfSegment(ref, saved) };
      }),

      delete_segment: Effect.fnUntraced(function* (keys) {
        const { id: segmentId, projectId } = yield* findSegment(keys);

        yield* segments
          .delete({ projectId, segmentId })
          .pipe(
            Effect.catchTag(
              "SegmentInUse",
              (error) =>
                refuseUsed({ project: keys.project, projectId }, error),
              Fn.flow(refuse(keys.project), Effect.fail)
            )
          );

        return { deleted: true as const };
      }),
    });
  })
);

/** @stability unstable */
export const segmentTools = McpServer.toolkit(toolkit).pipe(
  Layer.provide(handlers)
);
