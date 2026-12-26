import type { EnvironmentId } from "@louver/contracts/id";
import { EnvironmentNotFound } from "@louver/contracts/project/environment";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Record from "effect/Record";

import { isCurrentRevision, unconfigured } from "./current-config.ts";
import { segmentReader } from "./read-segments.ts";

/** The rules of an environment. Other rules always have another `id`, even if they have the same `version`. */
export interface ServedRules {
  readonly id: string;
  readonly ruleset: Ruleset;
}

const keepUnchanged = <Value>(
  before: Record.ReadonlyRecord<string, Value> | undefined,
  after: Record.ReadonlyRecord<string, Value>
) =>
  Record.map(after, (value, key) => {
    const known = before?.[key];

    return known !== undefined && Equal.equals(known, value) ? known : value;
  });

/** Reads everything that an environment serves. Pass what you read last: if nothing changed since then, you get it back for the price of one row. A flag or a segment that did not change stays the same object. */
export const rulesetReader = Effect.gen(function* () {
  const { select, snapshot, tables } = yield* Database;
  const { environments, flagConfigs, flagRevisions, flags } = tables;
  const readSegments = yield* segmentReader;

  const findEnvironment = Effect.fnUntraced(function* (
    environmentId: EnvironmentId
  ) {
    const [environment] = yield* select({
      projectId: environments.projectId,
      version: environments.version,
      versionId: environments.versionId,
    })
      .from(environments)
      .where(eq(environments.id, environmentId));

    return environment ?? (yield* new EnvironmentNotFound({ environmentId }));
  });

  return Effect.fnUntraced(function* (
    environmentId: EnvironmentId,
    latest?: ServedRules
  ) {
    const { projectId, version, versionId } =
      yield* findEnvironment(environmentId);

    const id = `${versionId} ${version}`;

    if (latest?.id === id) {
      return latest;
    }

    const flagRows = yield* select({
      key: flags.key,
      defaultVariants: flags.defaultVariants,
      flag: {
        clientSide: flags.clientSide,
        salt: flags.salt,
        variants: flags.variants,
      },
      config: flagRevisions.config,
    })
      .from(flags)
      .leftJoin(
        flagConfigs,
        and(
          eq(flagConfigs.flagId, flags.id),
          eq(flagConfigs.environmentId, environmentId)
        )
      )
      .leftJoin(flagRevisions, isCurrentRevision(tables))
      .where(eq(flags.projectId, projectId));

    const served = Record.fromIterableWith(
      flagRows,
      ({ config, defaultVariants, flag, key }) => [
        key,
        { ...flag, ...(config ?? unconfigured(defaultVariants)) },
      ]
    );

    const known = yield* readSegments({ environmentId, projectId });

    const ruleset = {
      flags: keepUnchanged(latest?.ruleset.flags, served),
      segments: keepUnchanged(latest?.ruleset.segments, known),
      version,
    } satisfies Ruleset;

    return { id, ruleset } satisfies ServedRules;
  }, snapshot);
});
