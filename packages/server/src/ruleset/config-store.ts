import type { AuditEventSchema } from "@louver/contracts/audit/event";
import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { Actor } from "#server/audit/actor.ts";
import { Audit } from "#server/audit/audit.ts";
import { readVisible } from "#server/project/read-visible.ts";
import { ProjectRows, nextRevision } from "#server/project/rows.ts";

import type { RevisionTables } from "./current-revisions.ts";
import { revisionPage } from "./revision-page.ts";

/** A new configuration, and the revision that it is based on. */
export interface ConfigChange<Config> {
  readonly config: Config;
  readonly expectedRevision: number;
}

/**
 * Keeps the configurations of flags or of segments. Each environment has its own, and every saved
 * version stays.
 *
 * - `check`: returns the config to store, or fails if it is not valid. `found` is what `read` returned.
 * - `eventOf`: what the audit log says about the new `revision`.
 * - `idOf`: the ID of the flag or segment.
 * - `read`: returns what an environment has now, without a check of the role. The revision is 0 if nobody has saved anything there.
 *
 * A `ref` names the flag or the segment and the environment, and can have other properties, too.
 *
 * In what it returns, `get` and `history` fail if the caller cannot see the project, and `save` if they
 * are not an editor, or not an admin in an environment that only admins can change.
 */
export const configStore = Effect.fnUntraced(function* <
  Ref extends {
    readonly environmentId: EnvironmentId;
    readonly projectId: ProjectId;
  },
  Config,
  Found extends { readonly config: Config; readonly revision: number },
  Missing,
  Invalid,
>({
  check,
  eventOf,
  idOf,
  read,
  tables: { configs, idColumn, idName, revisions, savedIdColumn },
}: {
  readonly check: (
    config: Config,
    found: Found,
    ref: Ref
  ) => Effect.Effect<Config, Invalid>;
  readonly eventOf: (
    ref: Ref,
    found: Found,
    revision: number
  ) => typeof AuditEventSchema.Type;
  readonly idOf: (ref: Ref) => string;
  readonly read: (ref: Ref) => Effect.Effect<Found, Missing>;
  readonly tables: RevisionTables<string, Config>;
}) {
  const db = yield* Database;
  const audit = yield* Audit;
  const { changeServed, writeProject } = yield* ProjectRows;

  const saveIn = Effect.fnUntraced(function* (
    input: ConfigChange<Config> & Ref
  ) {
    const { config, environmentId, expectedRevision, projectId } = input;
    const found = yield* read(input);

    const revision = yield* nextRevision({
      current: found.revision,
      expected: expectedRevision,
    });

    const valid = yield* check(config, found, input);

    yield* db.insert(revisions).values({
      [idName]: idOf(input),
      actorId: yield* Actor,
      config: valid,
      createdAt: yield* DateTime.nowAsDate,
      environmentId,
      revision,
    });

    yield* db
      .insert(configs)
      .values({ [idName]: idOf(input), environmentId, revision })
      .onConflictDoUpdate({
        set: { revision },
        target: [idColumn, configs.environmentId],
      });

    yield* changeServed(projectId, environmentId);

    yield* audit.record(eventOf(input, found, revision));

    return { config: valid, revision };
  });

  return {
    get: (ref: Ref) =>
      readVisible(
        ref.projectId,
        Effect.map(read(ref), ({ config, revision }) => ({ config, revision }))
      ),
    history: (input: Ref & { readonly before?: number }) =>
      readVisible(
        input.projectId,
        Effect.andThen(
          read(input),
          revisionPage(db.select, revisions, {
            before: input.before,
            saved: and(
              eq(savedIdColumn, idOf(input)),
              eq(revisions.environmentId, input.environmentId)
            ),
          })
        )
      ),
    save: (input: ConfigChange<Config> & Ref) =>
      writeProject(input.projectId, "editor", saveIn(input)),
  };
});
