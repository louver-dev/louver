import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as HashMap from "effect/HashMap";
import * as HashSet from "effect/HashSet";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { FlagIdSchema } from "#contracts/id.ts";
import { SegmentIdSchema } from "#contracts/segment/id.ts";
import { SegmentOverviewSchema } from "#contracts/segment/overview.ts";

import type { ForgottenSchema } from "./live-parts.ts";
import { FlagOverviewSchema } from "./overview.ts";

const flags = Schema.Array(FlagOverviewSchema);
const segments = Schema.Array(SegmentOverviewSchema);

/** What the live stream of a project sends. `Snapshot` has all flags: forget the ones that you know. `Changed` has the flags that are new or different, in full, and the ids of the deleted flags. `SegmentsSnapshot` and `SegmentsChanged` do the same for segments. `ProjectChanged` comes at the start and whenever something in the project changed, and has only the new version of the project. `version` names what you know after the event. Every 15 seconds comes a `Changed` without flags and without a version: if you get nothing for longer, connect again. */
export const LiveFlagsSchema = Schema.TaggedUnion({
  Changed: {
    flags,
    deleted: Schema.Array(FlagIdSchema),
    version: Schema.optionalKey(Schema.String),
  },
  ProjectChanged: { version: Schema.String },
  SegmentsChanged: {
    segments,
    deleted: Schema.Array(SegmentIdSchema),
    version: Schema.String,
  },
  SegmentsSnapshot: { segments, version: Schema.String },
  Snapshot: { flags, version: Schema.String },
});

/** All flags or all segments of a project, with the `version` to follow them from. */
export const LiveSnapshotSchema = Schema.Union([
  LiveFlagsSchema.cases.SegmentsSnapshot,
  LiveFlagsSchema.cases.Snapshot,
]);

/** Whether an event has all flags or all segments. */
export const hasAllItems = LiveFlagsSchema.isAnyOf([
  "SegmentsSnapshot",
  "Snapshot",
]);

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

const put = <Item extends { readonly id: string }>(
  known: readonly Item[],
  sent: readonly Item[],
  event: typeof LiveFlagsSchema.Type
) => {
  if (!("deleted" in event)) {
    return keepEqual(known, sent);
  }

  const replaced = HashSet.fromIterable<string>([
    ...event.deleted,
    ...Arr.map(sent, ({ id }) => id),
  ]);

  return HashSet.isEmpty(replaced)
    ? known
    : [...Arr.filter(known, ({ id }) => !HashSet.has(replaced, id)), ...sent];
};

/** The flags of a project after an event of its live stream. A flag that did not change stays the same object, also in a new snapshot, and an event without a change returns `known` itself. */
export const applyLiveEvent = (
  known: typeof flags.Type,
  event: typeof ForgottenSchema.Type | typeof LiveFlagsSchema.Type
) => ("flags" in event ? put(known, event.flags, event) : known);

/** Does the same as `applyLiveEvent` for the segments of a project. */
export const applySegmentsEvent = (
  known: typeof segments.Type,
  event: typeof ForgottenSchema.Type | typeof LiveFlagsSchema.Type
) => ("segments" in event ? put(known, event.segments, event) : known);
