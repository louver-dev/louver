import { ManagementRpcs } from "@louver/rpc/management";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { DraftPlaceSchema } from "#dashboard/flag-config/drafts/all-drafts.ts";
import { configOfSegment } from "#dashboard/flag-config/drafts/segment-config.ts";
import { ShowsNames } from "#dashboard/projects/queries/project/stale-names.ts";

const { error: flagError, success } = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "flags.history",
});

const { error: segmentError } = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "segments.history",
});

/** A saved configuration with the name of the person who saved it. */
export type Revision = (typeof success.Type)[number];

/** The people who saved these `revisions`. Somebody whom an owner removed is missing. */
export const savedBy = (revisions: readonly Revision[]) =>
  Arr.flatMap(revisions, ({ actorId, actorName }) =>
    actorId === null || actorName === undefined
      ? []
      : [{ id: actorId, name: actorName }]
  );

/**
 * The saved configurations of a flag or a segment in an environment, the newest first. They begin
 * at `revision`. Pass the newest one that the page knows, so that a new one loads by itself. A segment has the shape
 * of a flag, and its rules have only their places as names.
 */
export class ListRevisions extends Query.InfiniteService<ListRevisions>()(
  "flags/ListRevisions",
  {
    args: { place: DraftPlaceSchema, revision: Schema.Natural },
    cursor: Schema.Natural,
    error: Schema.Union([flagError, segmentError]),
    page: success,
    items: (page) => page,
    key: ({ revision }) => `${revision}`,
    next: (page) =>
      Arr.last(page).pipe(
        Option.map(({ revision }) => revision),
        Option.filter((revision) => revision > 1)
      ),
    staleTime: "1 minute",
    tags: [ShowsNames],
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      LouverClient,
      (client) =>
        ({ place, revision: newest }, cursor) => {
          const from = {
            before: Option.getOrElse(cursor, () => Num.increment(newest)),
          };

          return "flagId" in place
            ? UiRpc.wrap(client["flags.history"]({ ...place, ...from }))
            : UiRpc.wrap(
                client["segments.history"]({ ...place, ...from })
              ).pipe(
                Effect.map(Arr.map(Struct.evolve({ config: configOfSegment })))
              );
        }
    )
  );
}
