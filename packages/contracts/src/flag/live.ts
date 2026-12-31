import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as HashMap from "effect/HashMap";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { SegmentIdSchema } from "#contracts/segment/id.ts";
import { ListedSegmentSchema } from "#contracts/segment/listed.ts";

const segments = Schema.Array(ListedSegmentSchema);

/** What the live stream of a project sends. `ProjectChanged` comes at the start and whenever something in the project changed, and has only the new version of the project. `SegmentsSnapshot` has all segments: forget the ones that you know. `SegmentsChanged` has the segments that are new or different, in full, and the ids of the deleted segments. `version` names what you know after the event. `SignOfLife` comes every 15 seconds: if you get nothing for longer, connect again. */
export const LiveFlagsSchema = Schema.TaggedUnion({
  ProjectChanged: { version: Schema.String },
  SegmentsChanged: {
    segments,
    deleted: Schema.Array(SegmentIdSchema),
    version: Schema.String,
  },
  SegmentsSnapshot: { segments, version: Schema.String },
  SignOfLife: {},
});

/** All segments of a project, with the `version` to follow them from. */
export const LiveSnapshotSchema = LiveFlagsSchema.cases.SegmentsSnapshot;

/** `sent` with the same objects as in `known` where nothing changed. */
export const keepEqual = <Item extends { readonly id: string }>(
  known: readonly Item[],
  sent: readonly Item[]
) => {
  const knownById = HashMap.fromIterable(
    Arr.map(known, (item) => [item.id, item] as const)
  );

  return Arr.map(sent, (item) =>
    HashMap.get(knownById, item.id).pipe(
      Option.filter(Equal.equals(item)),
      Option.getOrElse(() => item)
    )
  );
};
