import type { EnvironmentRefSchema } from "@louver/contracts/project/environment";
import * as Effect from "effect/Effect";
import * as Hash from "effect/Hash";

import type { ManagementError, Refused } from "./refused.ts";
import { refuse } from "./refused.ts";
import { requireVersion } from "./versions.ts";

/**
 * Reads and saves the configurations of flags or of segments. Each has a version: its place, its revision, and a hash of its content.
 *
 * @param calls - The calls of `Management` for flags or for segments.
 * @param options - `find` finds a configuration by the keys of its project, environment, and flag or segment. `idOf` returns the id of the flag or segment.
 * @returns `read` and `save` for a configuration that `find` returned. `history` and `replace` take the keys and find it first. `replace` saves nothing if the configuration has another version than `expectedVersion`.
 */
export const configVersionsIn = <
  Keys extends { readonly project: string },
  Ref extends typeof EnvironmentRefSchema.Type,
  Current extends { readonly config: unknown; readonly revision: number },
  Revision,
>(
  calls: {
    readonly getConfig: (ref: Ref) => Effect.Effect<Current, ManagementError>;
    readonly history: (
      page: Ref & { readonly before: number }
    ) => Effect.Effect<readonly Revision[], ManagementError>;
    readonly saveConfig: (
      input: Pick<Current, "config"> &
        Ref & { readonly expectedRevision: number }
    ) => Effect.Effect<Current, ManagementError>;
  },
  options: {
    readonly find: (keys: Keys) => Effect.Effect<Ref, Refused>;
    readonly idOf: (ref: Ref) => string;
  }
) => {
  const { find, idOf } = options;

  const versionOf = (ref: Ref, { config, revision }: Current) =>
    `${idOf(ref)}.${ref.environmentId}.${revision}.${Hash.hash(config)}`;

  const read = Effect.fnUntraced(function* (ref: Ref) {
    const current = yield* calls.getConfig(ref);

    return { ...current, version: versionOf(ref, current) };
  });

  const save = Effect.fnUntraced(function* (
    ref: Ref,
    change: Pick<Current, "config"> & { readonly expectedRevision: number }
  ) {
    const saved = yield* calls.saveConfig({ ...ref, ...change });

    return versionOf(ref, saved);
  });

  return {
    read,
    save,
    history: Effect.fnUntraced(function* (
      input: Keys & { readonly before?: number }
    ) {
      const { before = Number.MAX_SAFE_INTEGER, project } = input;
      const ref = yield* find(input);

      const revisions = yield* calls
        .history({ ...ref, before })
        .pipe(Effect.mapError(refuse(project)));

      return { revisions };
    }),
    replace: Effect.fnUntraced(function* (
      input: Keys &
        Pick<Current, "config"> & { readonly expectedVersion: string }
    ) {
      const { config, expectedVersion, project } = input;
      const ref = yield* find(input);

      const version = yield* read(ref).pipe(
        Effect.tap((current) => requireVersion(expectedVersion, current)),
        Effect.flatMap(({ revision }) =>
          save(ref, { config, expectedRevision: revision })
        ),
        Effect.mapError(refuse(project))
      );

      return { version };
    }),
  };
};
