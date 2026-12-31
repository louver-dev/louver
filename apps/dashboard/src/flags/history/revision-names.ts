import type { FlagRevisionSchema } from "@louver/contracts/flag/config";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";

import type { DraftPlace } from "#dashboard/flag-config/drafts/all-drafts.ts";
import { heldSegments } from "#dashboard/flags/rules/held-segments.ts";
import { segmentKeysIn } from "#dashboard/flags/rules/rule-segments.ts";
import { KeptCurrent } from "#dashboard/projects/components/kept-current.ts";
import { segmentNameOf } from "#dashboard/projects/name-of.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { SegmentsByKey } from "#dashboard/projects/queries/segments/segments-by-key.ts";

const askedBy = ({
  props: {
    place: { environmentId, projectId },
  },
  queries: { revisions },
}: {
  readonly props: { readonly place: DraftPlace };
  readonly queries: {
    readonly revisions: AsyncResult.AsyncResult<
      { readonly items: readonly (typeof FlagRevisionSchema.Type)[] },
      unknown
    >;
  };
}) => {
  const versions = revisions.pipe(
    AsyncResult.value,
    Option.map(({ items }) => Arr.map(items, ({ config }) => config)),
    Option.getOrElse(Arr.empty)
  );

  const keys = segmentKeysIn(versions);

  return Arr.isReadonlyArrayEmpty(keys)
    ? undefined
    : { environmentId, keys, projectId };
};

/**
 * The names of the segments in all versions of a flag that its history has loaded. Put `queries` and
 * `model` into the component, and read the names with `nameIn`. `held` and `model` keep the names that
 * are there while more of them load: call `heard` after every `onChange`. Draw `Kept`, which shows
 * nothing, and answer its message with the command `refresh`.
 */
export const revisionNames = {
  heard: (
    state: Parameters<typeof askedBy>[0] &
      Parameters<typeof heldSegments.heard>[1]
  ) => heldSegments.heard(state.props.place, state),
  Kept: <M>(
    html: Html.H<M>,
    {
      segments,
      version,
    }: {
      readonly segments: Query.Result<typeof SegmentsByKey>;
      readonly version: Query.Result<typeof WatchVersion>;
    },
    onOutdated: M
  ) => KeptCurrent(html, { onOutdated, newest: version, shown: segments }),
  model: heldSegments.model,
  nameIn: (queries: Parameters<typeof heldSegments.known>[0]) =>
    heldSegments.known(queries).pipe(
      Option.map(({ segments }) => segments),
      Option.getOrElse(Arr.empty),
      segmentNameOf
    ),
  queries: <M>(onChange: () => M) => ({
    held: heldSegments.query,
    segments: { onChange, args: askedBy, query: SegmentsByKey },
    version: {
      args: ({
        props: { place },
      }: {
        readonly props: { readonly place: DraftPlace };
      }) => ({
        projectId: place.projectId,
      }),
      query: WatchVersion,
    },
  }),
  refresh: (shown: Parameters<typeof askedBy>[0]) =>
    heldSegments.refresh(askedBy(shown)),
};
