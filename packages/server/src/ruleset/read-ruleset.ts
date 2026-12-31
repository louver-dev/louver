import type { EnvironmentId } from "@louver/contracts/id";
import { EnvironmentNotFound } from "@louver/contracts/project/environment";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type { Segment } from "@louver/core/ruleset/segment";
import { Database } from "@louver/db/database";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Record from "effect/Record";

import { emptySegment, unconfigured } from "./current-config.ts";
import type { CurrentRevisions } from "./current-revisions.ts";
import {
  currentRevisionsReader,
  savedFlags,
  savedSegments,
} from "./current-revisions.ts";
import { rulesIdOf } from "./served-environments.ts";

/** The rules of an environment. Other rules always have another `id`, even if they have the same `version`. */
export interface ServedRules {
  readonly id: string;
  readonly revisions: {
    readonly ofFlags: CurrentRevisions<FlagConfig>;
    readonly ofSegments: CurrentRevisions<Segment>;
  };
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

/** Reads everything that an environment serves. Pass what you read last: if nothing changed since then, you get it back for the price of one row. If something changed, only the configurations that somebody saved since then are loaded, and a flag or a segment that did not change stays the same object. */
export const rulesetReader = Effect.gen(function* () {
  const db = yield* Database;
  const { environments, flags, segments } = db.tables;

  const readFlagConfigs = yield* currentRevisionsReader(
    savedFlags,
    ({ config }) => config
  );

  const readSegmentConfigs = yield* currentRevisionsReader(
    savedSegments,
    ({ config }) => config
  );

  const findEnvironment = Effect.fnUntraced(function* (
    environmentId: EnvironmentId
  ) {
    const [environment] = yield* db
      .select({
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
    const environment = yield* findEnvironment(environmentId);
    const { projectId, version } = environment;
    const id = rulesIdOf(environment);

    if (latest?.id === id) {
      return latest;
    }

    const project = {
      environments: [{ id: environmentId, rulesId: id }],
      projectId,
    };

    const flagRows = yield* db
      .select({
        id: flags.id,
        key: flags.key,
        defaultVariants: flags.defaultVariants,
        flag: {
          clientSide: flags.clientSide,
          salt: flags.salt,
          variants: flags.variants,
        },
      })
      .from(flags)
      .where(eq(flags.projectId, projectId));

    const ofFlags = yield* readFlagConfigs(project, latest?.revisions.ofFlags);

    const served = Record.fromIterableWith(
      flagRows,
      ({ defaultVariants, flag, id: flagId, key }) => [
        key,
        {
          ...flag,
          ...(ofFlags.get(environmentId)?.byId.get(flagId)?.value ??
            unconfigured(defaultVariants)),
        },
      ]
    );

    const segmentRows = yield* db
      .select({ id: segments.id, key: segments.key })
      .from(segments)
      .where(eq(segments.projectId, projectId));

    const ofSegments = yield* readSegmentConfigs(
      project,
      latest?.revisions.ofSegments
    );

    const known = Record.fromIterableWith(
      segmentRows,
      ({ id: segmentId, key }) => [
        key,
        ofSegments.get(environmentId)?.byId.get(segmentId)?.value ??
          emptySegment,
      ]
    );

    const ruleset = {
      flags: keepUnchanged(latest?.ruleset.flags, served),
      segments: keepUnchanged(latest?.ruleset.segments, known),
      version,
    } satisfies Ruleset;

    return {
      id,
      ruleset,
      revisions: { ofFlags, ofSegments },
    } satisfies ServedRules;
  }, db.snapshot);
});
