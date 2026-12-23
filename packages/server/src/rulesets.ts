import { EnvironmentNotFound } from "@louver/contracts/environment";
import type { EnvironmentId } from "@louver/contracts/id";
import type { Ruleset } from "@louver/core/ruleset";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import type { Stream } from "effect";
import { Context, Effect, Equal, Layer } from "effect";

import { unconfigured } from "#server/unconfigured.ts";
import { watchEnvironments } from "#server/watch-environments.ts";

export class Rulesets extends Context.Service<
  Rulesets,
  {
    readonly get: (
      environmentId: EnvironmentId
    ) => Effect.Effect<Ruleset, EnvironmentNotFound>;
    /** Emits the current ruleset, then each newer one. A slow reader skips to the newest. Never wait for it inside a transaction, because it may only read after the commit. */
    readonly changes: (
      environmentId: EnvironmentId
    ) => Stream.Stream<Ruleset, EnvironmentNotFound>;
  }
>()("@louver/server/rulesets") {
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
          .where(eq(environments.id, environmentId))
          .orderBy(flags.id);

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
