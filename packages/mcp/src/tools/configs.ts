import type { FlagConfigRefSchema } from "@louver/contracts/flag/config";
import {
  CurrentConfigSchema,
  FlagRevisionSchema,
} from "@louver/contracts/flag/config";
import { ServedVariantSchema } from "@louver/contracts/flag/evaluation";
import { EvaluationContextSchema } from "@louver/contracts/ruleset/context";
import { Management } from "@louver/effect/management";
import { Key } from "@louver/effect/text";
import * as McpServer from "effect/ai/McpServer";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { findByKeyIn } from "../find-by-key.ts";
import { Refused, refuse } from "../refused.ts";
import {
  Version,
  requireVersion,
  versionOfConfig,
  versionOfFlag,
} from "../versions.ts";
import { withEnvironmentsIn } from "../with-environments.ts";
import { Config } from "./config.ts";
import { FlagDetails, environment, flag, project } from "./fields.ts";
import { reads, replaces } from "./hints.ts";

const place = { environment, flag, project };

const toolkit = Toolkit.make(
  Tool.make("get_flag", {
    description:
      "Shows one flag: its variants and, for each environment, the configuration and its version. The flag and each configuration have separate versions. Pass the version of the flag to update_flag, and the version of an environment to save_flag_config.",
    failure: Refused,
    parameters: Schema.Struct({ flag, project }),
    success: Schema.Struct({
      ...FlagDetails.fields,
      environments: Schema.Array(
        Schema.Struct({
          config: CurrentConfigSchema.fields.config,
          environment: Key,
          version: Version,
        })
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
    success: Schema.Struct({ on: Schema.Boolean, version: Version }),
  }).annotateMerge(replaces),
  Tool.make("save_flag_config", {
    description:
      'Replaces the whole configuration of a flag in one environment: targets, rules and rollout. Running apps get the change within seconds. First read the current configuration with get_flag, change only what you need, and pass all of it. This needs the role "editor", or "admin" if the environment has adminsOnly.',
    failure: Refused,
    parameters: Schema.Struct({
      ...place,
      config: Config,
      expectedVersion: Version.annotate({
        description:
          "The version of this environment from get_flag. If the configuration changed since then, nothing is saved.",
      }),
    }),
    success: Schema.Struct({ version: Version }),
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
  }).annotateMerge(reads),
  Tool.make("explain_flag", {
    description:
      'Shows which variant a user gets in one environment, and why. The reason is "off", "target", "rule" with the id of the rule, "fallthrough" if no target and no rule decided, or "missingContext" if the rollout of the fallthrough needs a kind that the context does not have. A rule with such a rollout is skipped. If rollout is true, the variant comes from a percentage.',
    failure: Refused,
    parameters: Schema.Struct({
      ...place,
      context: EvaluationContextSchema.annotate({
        description:
          'What the app knows about the user, for example {"user": {"key": "ada", "country": "DE"}}. Each kind needs a key. Pass all attributes that the rules test.',
      }),
    }),
    success: Schema.Struct({
      reason: ServedVariantSchema.fields.reason,
      value: Schema.Json,
      variant: Schema.String,
    }),
  }).annotateMerge(reads)
);

const handlers = toolkit.toLayer(
  Effect.gen(function* () {
    const management = yield* Management;
    const { environments, flags } = management;
    const { findConfig, findFlag } = findByKeyIn(management);
    const withEnvironments = withEnvironmentsIn(environments);

    const read = Effect.fnUntraced(function* (
      ref: typeof FlagConfigRefSchema.Type
    ) {
      const current = yield* flags.getConfig(ref);

      return { ...current, version: versionOfConfig(ref, current) };
    });

    const save = Effect.fnUntraced(function* (
      ref: typeof FlagConfigRefSchema.Type,
      change: Pick<typeof CurrentConfigSchema.Type, "config"> & {
        readonly expectedRevision: number;
      }
    ) {
      const saved = yield* flags.saveConfig({ ...ref, ...change });

      return versionOfConfig(ref, saved);
    });

    return toolkit.of({
      get_flag: Effect.fnUntraced(function* (keys) {
        const found = yield* findFlag(keys);

        const all = yield* withEnvironments(keys.project, found, (ref) =>
          read({ ...ref, flagId: found.id })
        );

        return { ...all, version: versionOfFlag(found) };
      }),

      turn_flag: Effect.fnUntraced(function* ({ on, ...keys }) {
        const ref = yield* findConfig(keys);

        const version = yield* read(ref).pipe(
          Effect.flatMap((current) =>
            current.config.on === on
              ? Effect.succeed(current.version)
              : save(ref, {
                  config: { ...current.config, on },
                  expectedRevision: current.revision,
                })
          ),
          Effect.mapError(refuse(keys.project))
        );

        return { on, version };
      }),

      save_flag_config: Effect.fnUntraced(function* ({
        config,
        expectedVersion,
        ...keys
      }) {
        const ref = yield* findConfig(keys);

        const version = yield* read(ref).pipe(
          Effect.tap((current) => requireVersion(expectedVersion, current)),
          Effect.flatMap(({ revision }) =>
            save(ref, { config, expectedRevision: revision })
          ),
          Effect.mapError(refuse(keys.project))
        );

        return { version };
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

      explain_flag: Effect.fnUntraced(function* ({ context, ...keys }) {
        const ref = yield* findConfig(keys);

        return yield* flags
          .evaluate({ ...ref, context })
          .pipe(Effect.mapError(refuse(keys.project)));
      }),
    });
  })
);

/** @stability unstable */
export const configTools = McpServer.toolkit(toolkit).pipe(
  Layer.provide(handlers)
);
