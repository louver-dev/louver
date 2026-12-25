import type { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as HashMap from "effect/HashMap";
import * as HashSet from "effect/HashSet";
import * as Match from "effect/Match";
import * as Option from "effect/Option";

export type Flags = readonly (typeof FlagOverviewSchema.Type)[];

const keepEqual = (known: Flags, flags: Flags) => {
  const knownById = HashMap.fromIterable(
    Arr.map(known, (flag) => [flag.id, flag] as const)
  );

  return Arr.map(flags, (flag) =>
    HashMap.get(knownById, flag.id).pipe(
      Option.filter(Equal.equals(flag)),
      Option.getOrElse(() => flag)
    )
  );
};

/**
 * The flags of a project after an event of its live stream. A flag that did not change stays the
 * same object, also in a new snapshot, and an event without a change returns `known` itself.
 */
export const applyLiveEvent = (
  known: Flags,
  event: typeof LiveFlagsSchema.Type
) =>
  Match.valueTags(event, {
    Changed: ({ deleted, flags }) => {
      const replaced = HashSet.fromIterable([
        ...deleted,
        ...Arr.map(flags, ({ id }) => id),
      ]);

      return HashSet.isEmpty(replaced)
        ? known
        : [
            ...Arr.filter(known, ({ id }) => !HashSet.has(replaced, id)),
            ...flags,
          ];
    },
    Snapshot: ({ flags }) => keepEqual(known, flags),
  });
