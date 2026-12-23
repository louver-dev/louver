import {
  CurrentConfigSchema,
  FlagRevisionSchema,
} from "@louver/contracts/flag-config";
import type { FlagRefSchema } from "@louver/contracts/project-flag";
import { Effect, Layer, Schema } from "effect";
import { McpServer, Tool, Toolkit } from "effect/ai";
import { Management } from "louver/management";
import { Key } from "louver/text";

import { makeFindByKey } from "#mcp/find-by-key.ts";
import { Refused, refuse } from "#mcp/refused.ts";
import { Config } from "#mcp/tools/config.ts";
import { FlagDetails, environment, flag, project } from "#mcp/tools/fields.ts";
import { reads, replaces } from "#mcp/tools/hints.ts";

const place = { environment, flag, project };

const toolkit = Toolkit.make(
  Tool.make("get_flag", {
    description:
      "Shows one flag: its variants and, for each environment, the configuration and its revision. The flag and each configuration have separate revisions. Pass the revision of the flag to update_flag, and the revision of an environment to save_flag_config.",
    failure: Refused,
    parameters: Schema.Struct({ flag, project }),
    success: Schema.Struct({
      ...FlagDetails.fields,
      environments: Schema.Array(
        Schema.Struct({ ...CurrentConfigSchema.fields, environment: Key })
      ),
    }),
  }).annotateMerge(reads),
  Tool.make("turn_flag", {
    description:
      'Turns a flag on or off in one environment. Running apps get the change within seconds. The targets, rules and fallthrough stay as they are. While a flag is off, everybody gets its offVariant. This needs the role "editor", or "admin" if the environment has adminsOnly.',
    failure: Refused,
    parameters: Schema.Struct({
      ...place,
      on: Schema.Boolean.annotate({
        description: "True turns the flag on, false turns it off.",
      }),
    }),
    success: Schema.Struct({ on: Schema.Boolean, revision: Schema.Natural }),
  }).annotateMerge(replaces),
  Tool.make("save_flag_config", {
    description:
      'Replaces the whole configuration of a flag in one environment: targets, rules and rollout. Running apps get the change within seconds. First read the current configuration with get_flag, change only what you need, and pass all of it. This needs the role "editor", or "admin" if the environment has adminsOnly.',
    failure: Refused,
    parameters: Schema.Struct({
      ...place,
      config: Config,
      expectedRevision: Schema.Natural.annotate({
        description:
          "The revision of this environment from get_flag. It is 0 if nobody saved a configuration yet. If somebody saved another one since then, nothing is saved.",
      }),
    }),
    success: Schema.Struct({ revision: Schema.Natural }),
  }).annotateMerge(replaces),
  Tool.make("flag_history", {
    description:
      "Lists the saved configurations of a flag in one environment, the newest first, at most 20 per call. Each entry has the time and the id of the user who saved it. Use it to find out who changed a flag, or to find an old configuration to save again with save_flag_config.",
    failure: Refused,
    parameters: Schema.Struct({
      ...place,
      before: Schema.optionalKey(
        Schema.Natural.annotate({
          description:
            "Returns only revisions lower than this one. To get older entries, pass the lowest revision that you have.",
        })
      ),
    }),
    success: Schema.Struct({ revisions: Schema.Array(FlagRevisionSchema) }),
  }).annotateMerge(reads)
);

const handlers = toolkit.toLayer(
  Effect.gen(function* () {
    const { environments, flags } = yield* Management;
    const { findConfig, findFlag } = yield* makeFindByKey;

    const configsOf = Effect.fnUntraced(function* (
      ref: typeof FlagRefSchema.Type
    ) {
      return yield* Effect.forEach(
        yield* environments.list(ref.projectId),
        Effect.fnUntraced(function* ({ id: environmentId, key }) {
          const current = yield* flags.getConfig({ ...ref, environmentId });

          return { ...current, environment: key };
        }),
        { concurrency: "unbounded" }
      );
    });

    return toolkit.of({
      get_flag: Effect.fnUntraced(function* (keys) {
        const found = yield* findFlag(keys);

        const configs = yield* configsOf({
          flagId: found.id,
          projectId: found.projectId,
        }).pipe(Effect.mapError(refuse(keys.project)));

        return { ...found, environments: configs };
      }),

      turn_flag: Effect.fnUntraced(function* ({ on, ...keys }) {
        const ref = yield* findConfig(keys);

        return yield* flags.getConfig(ref).pipe(
          Effect.flatMap(({ config, revision }) =>
            config.on === on
              ? Effect.succeed({ on, revision })
              : flags
                  .saveConfig({
                    ...ref,
                    config: { ...config, on },
                    expectedRevision: revision,
                  })
                  .pipe(
                    Effect.map((saved) => ({ on, revision: saved.revision }))
                  )
          ),
          Effect.mapError(refuse(keys.project))
        );
      }),

      save_flag_config: Effect.fnUntraced(function* ({
        config,
        expectedRevision,
        ...keys
      }) {
        const ref = yield* findConfig(keys);

        return yield* flags
          .saveConfig({ ...ref, config, expectedRevision })
          .pipe(Effect.mapError(refuse(keys.project)));
      }),

      flag_history: Effect.fnUntraced(function* ({
        before = Number.MAX_SAFE_INTEGER,
        ...keys
      }) {
        const ref = yield* findConfig(keys);

        const revisions = yield* flags
          .history({ ...ref, before })
          .pipe(Effect.mapError(refuse(keys.project)));

        return { revisions };
      }),
    });
  })
);

/** @stability unstable */
export const configTools = McpServer.toolkit(toolkit).pipe(
  Layer.provide(handlers)
);
