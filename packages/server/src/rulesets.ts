import { EnvironmentNotFound } from "@louver/contracts/environment";
import type { EnvironmentId } from "@louver/contracts/id";
import type { Ruleset } from "@louver/core/ruleset";
import { ChangeSignal } from "@louver/db/change-signal";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import { Context, Effect, Layer, RcMap, Schedule, Scope, Stream } from "effect";

import { unconfigured } from "#server/unconfigured.ts";

const longestDelayOfLostSignals = "30 seconds";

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
      const signal = yield* ChangeSignal;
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

      const readUntilItWorks = (environmentId: EnvironmentId) =>
        read(environmentId).pipe(
          Effect.tapErrorTag("EffectDrizzleQueryError", (error) =>
            Effect.logWarning("Reading a ruleset failed", error)
          ),
          Effect.retry({
            schedule: Schedule.spaced("1 second"),
            while: ({ _tag }) => _tag === "EffectDrizzleQueryError",
          }),
          Effect.catchTag("EffectDrizzleQueryError", Effect.die),
          Effect.annotateLogs({ environmentId })
        );

      const ownContext = yield* Effect.context();

      const watched: RcMap.RcMap<
        EnvironmentId,
        Stream.Stream<Ruleset, EnvironmentNotFound>
      > = yield* RcMap.make({
        lookup: (environmentId: EnvironmentId) => {
          const rulesets: Stream.Stream<Ruleset, EnvironmentNotFound> = signal
            .changes(environmentId)
            .pipe(
              Stream.merge(
                Stream.drop(Stream.tick(longestDelayOfLostSignals), 1)
              ),
              Stream.buffer({ capacity: 1, strategy: "sliding" }),
              Stream.mapEffect(() => readUntilItWorks(environmentId)),
              Stream.changesWith(
                (left, right) => left.version === right.version
              ),
              Stream.tapCause(() => RcMap.invalidate(watched, environmentId))
            );

          return rulesets.pipe(
            Stream.broadcast({ capacity: 1, replay: 1, strategy: "sliding" }),
            Effect.updateContext((caller: Context.Context<Scope.Scope>) =>
              Context.add(
                ownContext,
                Scope.Scope,
                Context.get(caller, Scope.Scope)
              )
            )
          );
        },
      });

      return {
        changes: (environmentId) =>
          Stream.unwrap(RcMap.get(watched, environmentId)),
        get: Effect.fn("Rulesets.get")(
          read,
          Effect.catchTag("EffectDrizzleQueryError", Effect.die)
        ),
      };
    })
  );
}
