import { Forbidden } from "@louver/contracts/project/access";
import type {
  KeyDeletionSchema,
  PlacesSchema,
  UnwantedKeySchema,
} from "@louver/contracts/ruleset/key-places";
import { PlacesChanged } from "@louver/contracts/ruleset/key-places";
import { Database } from "@louver/db/database";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Stream from "effect/Stream";

import { Audit, events } from "#server/audit/audit.ts";
import { FlagConfigs } from "#server/flag/configs.ts";
import { requireOwner } from "#server/project/access.ts";
import {
  CallerSession,
  requireSession,
} from "#server/project/caller-session.ts";
import { ProjectRows } from "#server/project/rows.ts";
import { SegmentConfigs } from "#server/segment/configs.ts";

import { keyFinder } from "./find-key.ts";
import type { CleanedVersion, KeyDeletion } from "./key-source.ts";
import { pause } from "./portions.ts";
import { sourcesOfKeys } from "./sources.ts";

type Places = typeof PlacesSchema.Type;

type Unwanted = typeof UnwantedKeySchema.Type;

const countOf = (
  type: "flag" | "segment",
  versions: readonly CleanedVersion[]
) =>
  new Set(
    Arr.flatMap(versions, (version) =>
      version.type === type ? [version.id] : []
    )
  ).size;

const deletedFrom = (versions: Arr.NonEmptyReadonlyArray<CleanedVersion>) => {
  const { project, projectId } = Arr.headNonEmpty(versions);

  return events["contextKey.deleted"].make({
    projectId,
    flags: countOf("flag", versions),
    key: project.key,
    olderVersions: Arr.countBy(versions, ({ isInUse }) => !isInUse),
    segments: countOf("segment", versions),
  });
};

const timeLimit = "1 minute";

/** Finds a key that apps send in the context, such as the ID of a person, and deletes it from all projects. Only an owner can do it. */
export class ContextKeys extends Context.Service<
  ContextKeys,
  {
    /** Returns every place with the key, and what `delete` does there. If a project changes during the search, it searches again. It fails with `PlacesChanged` if projects changed during three searches in a row. */
    readonly search: (
      unwanted: Unwanted
    ) => Effect.Effect<Places, Forbidden | PlacesChanged>;
    /**
     * Deletes the key from all versions of all flags and segments. If an environment uses the key now, it gets a new version without it, and the apps follow. Older versions change in place.
     *
     * Pass the `state` that `search` returned for the same key. It fails with `PlacesChanged` if somebody changed a project since then, and then it deletes nothing.
     *
     * The first transaction changes all versions in use, and up to 2,000 older ones of flags and of segments, or about 32 MiB of each. If there are more, they follow in further transactions, with a short pause before each, so that other people can save in between. Without the pause, a Durable Object would let nobody in. It goes on if the caller stops to wait. It ends early with `Forbidden` if the caller loses the rights meanwhile. At the end it searches once more, and again if a project changed during that search, but at most three times.
     */
    readonly delete: (
      input: Pick<Places, "state"> & Unwanted
    ) => Effect.Effect<
      typeof KeyDeletionSchema.Type,
      Forbidden | PlacesChanged
    >;
  }
>()("@louver/server/context-key/context-keys/ContextKeys") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const audit = yield* Audit;
      const db = yield* Database;
      const scope = yield* Effect.scope;
      const { writeProject } = yield* ProjectRows;
      const sources = yield* sourcesOfKeys;
      const { find, isGone, stateFor } = yield* keyFinder(sources);

      const changeAsOwner = <A, E, R>(change: Effect.Effect<A, E, R>) =>
        db.transaction(
          requireSession(() => new Forbidden({ needs: "owner" })).pipe(
            Effect.andThen(requireOwner),
            Effect.andThen(
              Effect.provideService(change, CallerSession, Effect.void)
            )
          ),
          { timeLimit }
        );

      const record = (cleaned: readonly CleanedVersion[]) =>
        Effect.forEach(
          Record.values(Arr.groupBy(cleaned, ({ projectId }) => projectId)),
          (versions) => {
            const event = deletedFrom(versions);

            return writeProject(event.projectId, "admin", audit.record(event));
          },
          { concurrency: 1, discard: true }
        ).pipe(Effect.orDie);

      const cleanOlder = Effect.fnUntraced(function* (
        deletion: KeyDeletion,
        after: number
      ) {
        const { cleaned, next } = yield* deletion.cleanOlder(after);

        yield* record(cleaned);

        return [[], next] as const;
      });

      const cleanRest = (deletion: KeyDeletion, start: Option.Option<number>) =>
        Option.match(start, {
          onNone: () => Effect.void,
          onSome: (first) =>
            Stream.paginate(first, (after) =>
              changeAsOwner(cleanOlder(deletion, after)).pipe(
                Effect.delay(pause)
              )
            ).pipe(Stream.runDrain),
        });

      const deleteEverywhere = Effect.fnUntraced(function* ({
        state: expected,
        ...unwanted
      }: Pick<Places, "state"> & Unwanted) {
        const started = yield* changeAsOwner(
          Effect.gen(function* () {
            if ((yield* stateFor(unwanted)) !== expected) {
              return yield* new PlacesChanged();
            }

            const steps = yield* Effect.forEach(
              sources,
              Effect.fnUntraced(function* (source) {
                const deletion = yield* source.beginDeletion(unwanted);
                const inUse = yield* deletion.cleanInUse;
                const { cleaned, next } = yield* deletion.cleanOlder(0);

                return { cleaned: [...inUse, ...cleaned], deletion, next };
              }),
              { concurrency: 1 }
            );

            yield* record(Arr.flatMap(steps, ({ cleaned }) => cleaned));

            return steps;
          })
        );

        yield* Effect.forEach(
          started,
          ({ deletion, next }) => cleanRest(deletion, next),
          { concurrency: 1, discard: true }
        );

        return { isGone: yield* isGone(unwanted) };
      });

      return ContextKeys.of({
        delete: Effect.fn("ContextKeys.delete")((input) =>
          deleteEverywhere(input).pipe(
            Effect.forkIn(scope),
            Effect.flatMap((deletion) => Fiber.join(deletion))
          )
        ),

        search: Effect.fn("ContextKeys.search")(function* (unwanted) {
          yield* requireOwner;

          return yield* find(unwanted);
        }),
      });
    })
  ).pipe(
    Layer.provide([
      Digest.layerWebCrypto,
      FlagConfigs.layer,
      ProjectRows.layer,
      SecureRandom.layerWebCrypto,
      SegmentConfigs.layer,
    ])
  );
}
