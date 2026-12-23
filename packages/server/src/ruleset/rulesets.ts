import { EnvironmentNotFound } from "@louver/contracts/environment";
import type { EnvironmentId } from "@louver/contracts/id";
import type { Ruleset } from "@louver/core/ruleset";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Layer from "effect/Layer";
import type * as Stream from "effect/Stream";

import { unconfigured } from "~/ruleset/unconfigured.ts";
import { watchEnvironments } from "~/ruleset/watch-environments.ts";

export class Rulesets extends Context.Service<
  Rulesets,
  {
    readonly get: (
      environmentId: EnvironmentId
    ) => Effect.Effect<Ruleset, EnvironmentNotFound>;
    /** Emits the current rules and then each newer version. A slow reader gets only the newest version. Do not wait for this stream in a transaction, because it reads only committed changes. */
    readonly changes: (
      environmentId: EnvironmentId
    ) => Stream.Stream<Ruleset, EnvironmentNotFound>;
  }
>()("@louver/server/ruleset/rulesets") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { select, tables } = yield* Database;
      const { environments, flagConfigs, flagRevisions, flags } = tables;

      const read = Effect.fnUntraced(function* (environmentId: EnvironmentId) {
        const rows = yield* select({
          version: environments.version,
          key: flags.key,
          defaultVariants: flags.defaultVariants,
          flag: {
            clientSide: flags.clientSide,
            salt: flags.salt,
            variants: flags.variants,
          },
          config: flagRevisions.config,
        })
          .from(environments)
          .leftJoin(flags, eq(flags.projectId, environments.projectId))
          .leftJoin(
            flagConfigs,
            and(
              eq(flagConfigs.flagId, flags.id),
              eq(flagConfigs.environmentId, environments.id)
            )
          )
          .leftJoin(
            flagRevisions,
            and(
              eq(flagRevisions.flagId, flagConfigs.flagId),
              eq(flagRevisions.environmentId, flagConfigs.environmentId),
              eq(flagRevisions.revision, flagConfigs.revision)
            )
          )
          .where(eq(environments.id, environmentId));

        const [first] = rows;

        if (first === undefined) {
          return yield* new EnvironmentNotFound({ environmentId });
        }

        const served = rows.flatMap(({ config, defaultVariants, flag, key }) =>
          flag === null || key === null || defaultVariants === null
            ? []
            : [
                [
                  key,
                  { ...flag, ...(config ?? unconfigured(defaultVariants)) },
                ] as const,
              ]
        );

        return {
          version: first.version,
          flags: Object.fromEntries(served),
          segments: {},
        };
      });

      const changes = yield* watchEnvironments({
        isSame: (left: Ruleset, right) => Equal.equals(left, right),
        read,
      });

      return {
        changes,
        get: Effect.fn("Rulesets.get")(
          read,
          Effect.catchTag("EffectDrizzleQueryError", Effect.die)
        ),
      };
    })
  );
}
