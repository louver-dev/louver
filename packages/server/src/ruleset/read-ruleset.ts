import type { EnvironmentId } from "@louver/contracts/id";
import { EnvironmentNotFound } from "@louver/contracts/project/environment";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";

import {
  emptySegment,
  isCurrentRevision,
  isCurrentSegmentRevision,
  unconfigured,
} from "./current-config.ts";

/** Reads everything that an environment serves. */
export const rulesetReader = Effect.gen(function* () {
  const { select, snapshot, tables } = yield* Database;

  const {
    environments,
    flagConfigs,
    flagRevisions,
    flags,
    segmentConfigs,
    segmentRevisions,
    segments,
  } = tables;

  const readFlags = Effect.fnUntraced(function* (environmentId: EnvironmentId) {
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
      .leftJoin(flagRevisions, isCurrentRevision(tables))
      .where(eq(environments.id, environmentId));

    const [first] = rows;

    if (first === undefined) {
      return yield* new EnvironmentNotFound({ environmentId });
    }

    const served = Arr.flatMap(rows, ({ config, defaultVariants, flag, key }) =>
      flag === null || key === null || defaultVariants === null
        ? []
        : [
            [
              key,
              { ...flag, ...(config ?? unconfigured(defaultVariants)) },
            ] as const,
          ]
    );

    return { version: first.version, flags: Record.fromEntries(served) };
  });

  const readSegments = Effect.fnUntraced(function* (
    environmentId: EnvironmentId
  ) {
    const rows = yield* select({
      key: segments.key,
      config: segmentRevisions.config,
    })
      .from(environments)
      .innerJoin(segments, eq(segments.projectId, environments.projectId))
      .leftJoin(
        segmentConfigs,
        and(
          eq(segmentConfigs.segmentId, segments.id),
          eq(segmentConfigs.environmentId, environments.id)
        )
      )
      .leftJoin(segmentRevisions, isCurrentSegmentRevision(tables))
      .where(eq(environments.id, environmentId));

    return Record.fromIterableWith(rows, ({ config, key }) => [
      key,
      config ?? emptySegment,
    ]);
  });

  return Effect.fnUntraced(function* (environmentId: EnvironmentId) {
    const served = yield* readFlags(environmentId);
    const known = yield* readSegments(environmentId);

    return { ...served, segments: known } satisfies Ruleset;
  }, snapshot);
});
