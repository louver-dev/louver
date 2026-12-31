import type { CurrentConfigSchema } from "@louver/contracts/flag/config";
import { KeySchema } from "@louver/contracts/key";
import { segmentsIn } from "@louver/contracts/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import type { Draft } from "#dashboard/flag-config/draft.ts";

import { heldSegments } from "./held-segments.ts";

const isKey = Schema.is(KeySchema);

/** The keys of all segments that these versions of a flag ask for. A rule that is not finished can have none. */
export const segmentKeysIn = (
  versions: readonly Parameters<typeof segmentsIn>[0][]
) => {
  const keys = Arr.flatMap(versions, (version) => segmentsIn(version));

  return Arr.filter(Arr.dedupe(keys), (key) => isKey(key));
};

/** The versions of a flag that its page shows: the saved one, and the `draft` with the one that it is based on. */
export const shownVersions = (
  current: Option.Option<typeof CurrentConfigSchema.Type>,
  draft: Option.Option<Draft>
) => [
  ...current.pipe(
    Option.map(({ config }) => config),
    Option.toArray
  ),
  ...Option.match(draft, {
    onNone: () => [],
    onSome: ({ base, config }) => [base.config, config],
  }),
];

/**
 * Whether the page of a flag asks for its segments again after a change in the project. Without a
 * segment in the rules, it only needs to know once that the project has one.
 */
export const followsSegments = (
  segments: Parameters<typeof heldSegments.known>[0]["segments"]
) =>
  !segments.pipe(
    AsyncResult.value,
    Option.exists(
      ({ keys, total }) => Arr.isReadonlyArrayEmpty(keys) && total > 0
    )
  );

/**
 * What the page of a flag knows of the segments in its rules. `goneSegments` has the keys that belong
 * to no segment any more. `hasSegments` says whether the project has one at all, and is also true as
 * long as nobody knows. With `segmentsFailed`, the saved rules ask for a segment that did not load.
 */
export const knownSegments = (
  queries: Parameters<typeof heldSegments.known>[0],
  current: typeof CurrentConfigSchema.Type
) => {
  const answer = heldSegments.known(queries);

  const keys = Option.match(answer, {
    onNone: () => [],
    onSome: (known) => known.keys,
  });

  const segments = Option.match(answer, {
    onNone: () => [],
    onSome: (known) => known.segments,
  });

  return {
    segments,
    goneSegments: Arr.difference(
      keys,
      Arr.map(segments, ({ key }) => key)
    ),
    hasSegments: Option.match(answer, {
      onNone: () => true,
      onSome: ({ total }) => total > 0,
    }),
    segmentsFailed:
      AsyncResult.isFailure(queries.segments) &&
      Arr.isReadonlyArrayNonEmpty(
        Arr.difference(segmentKeysIn([current.config]), keys)
      ),
  };
};
