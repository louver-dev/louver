import type { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type { ForgottenSchema } from "@louver/contracts/flag/live-parts";
import type { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as HashSet from "effect/HashSet";
import * as Option from "effect/Option";

/** The segments that a page from before has after an event of the live stream. */
export const applySegmentsEvent = (
  known: readonly (typeof ListedSegmentSchema.Type)[],
  event: typeof ForgottenSchema.Type | typeof LiveFlagsSchema.Type
) => {
  if (!("segments" in event)) {
    return known;
  }

  const { segments: sent } = event;

  if (!("deleted" in event)) {
    return sent;
  }

  const replaced = HashSet.fromIterable<string>([
    ...event.deleted,
    ...Arr.map(sent, ({ id }) => id),
  ]);

  return HashSet.isEmpty(replaced)
    ? known
    : [...Arr.filter(known, ({ id }) => !HashSet.has(replaced, id)), ...sent];
};

/** The revisions of the segments for testers and partners, 0 for one that is gone. */
export const revisionsOf = (
  all: readonly Pick<typeof ListedSegmentSchema.Type, "key" | "revision">[]
) =>
  Arr.map(["testers", "partners"], (name) => [
    name,
    Fn.pipe(
      all,
      Arr.findFirst(({ key }) => key === name),
      Option.match({ onNone: () => 0, onSome: ({ revision }) => revision })
    ),
  ]);
