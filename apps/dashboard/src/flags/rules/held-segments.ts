import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import type * as Query from "effect/ui/Query";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import type { DraftPlace } from "#dashboard/flag-config/drafts/all-drafts.ts";
import { SegmentsByKey } from "#dashboard/projects/queries/segments/segments-by-key.ts";

const HeldSchema = Schema.optional(SegmentsByKey.args);

/**
 * Keeps the segments that a component knows, while it asks for more of them and when those do not
 * load. Put `model` and `query` into the component, under the name `held`. Call `heard` after every
 * change of the query that asks, and read the segments with `known`. The command `refresh` loads what
 * the query has `asked` for again, and nothing that another component shows.
 */
export const heldSegments = {
  heard: (
    { environmentId, projectId }: DraftPlace,
    {
      model,
      queries,
    }: {
      readonly model: { readonly held?: typeof HeldSchema.Type };
      readonly queries: {
        readonly segments: Query.Result<typeof SegmentsByKey>;
      };
    }
  ) => ({
    held: AsyncResult.value(queries.segments).pipe(
      Option.match({
        onNone: () => model.held,
        onSome: ({ keys }) => ({ environmentId, keys, projectId }),
      })
    ),
  }),
  known: ({
    held,
    segments,
  }: {
    readonly held: Query.Result<typeof SegmentsByKey>;
    readonly segments: Query.Result<typeof SegmentsByKey>;
  }) =>
    AsyncResult.value(segments).pipe(
      Option.orElse(() => AsyncResult.value(held))
    ),
  model: HeldSchema,
  query: {
    args: ({
      model: { held },
    }: {
      readonly model: { readonly held?: typeof HeldSchema.Type };
    }) => held,
    dropPrevious: true as const,
    query: SegmentsByKey,
    restore: false as const,
  },
  refresh: (asked: typeof HeldSchema.Type) =>
    loadAgain(
      "flags/RefreshRuleSegments",
      asked === undefined ? SegmentsByKey : SegmentsByKey.entry(asked)
    ).make(),
};
