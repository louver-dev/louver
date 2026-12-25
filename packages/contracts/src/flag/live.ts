import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as HashMap from "effect/HashMap";
import * as HashSet from "effect/HashSet";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { FlagIdSchema } from "../id.ts";
import { FlagOverviewSchema } from "./overview.ts";

const flags = Schema.Array(FlagOverviewSchema);

/** What the live stream of a project sends. `Snapshot` comes first and has all flags: forget everything that you know from an earlier stream. `Changed` has the flags that are new or different, in full, and the ids of the deleted flags. Every 15 seconds comes a `Changed`, even if it is empty: if you get nothing for longer, connect again. */
export const LiveFlagsSchema = Schema.TaggedUnion({
  Changed: { deleted: Schema.Array(FlagIdSchema), flags },
  Snapshot: { flags },
});

const keepEqual = (known: typeof flags.Type, sent: typeof flags.Type) => {
  const knownById = HashMap.fromIterable(
    Arr.map(known, (flag) => [flag.id, flag] as const)
  );

  return Arr.map(sent, (flag) =>
    HashMap.get(knownById, flag.id).pipe(
      Option.filter(Equal.equals(flag)),
      Option.getOrElse(() => flag)
    )
  );
};

/** The flags of a project after an event of its live stream. A flag that did not change stays the same object, also in a new snapshot, and an event without a change returns `known` itself. */
export const applyLiveEvent = (
  known: readonly (typeof FlagOverviewSchema.Type)[],
  event: typeof LiveFlagsSchema.Type
) => {
  if (LiveFlagsSchema.guards.Snapshot(event)) {
    return keepEqual(known, event.flags);
  }

  const replaced = HashSet.fromIterable([
    ...event.deleted,
    ...Arr.map(event.flags, ({ id }) => id),
  ]);

  return HashSet.isEmpty(replaced)
    ? known
    : [
        ...Arr.filter(known, ({ id }) => !HashSet.has(replaced, id)),
        ...event.flags,
      ];
};
