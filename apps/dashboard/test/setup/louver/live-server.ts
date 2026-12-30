import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type {
  LiveListSchema,
  LivePartsSchema,
} from "@louver/contracts/flag/live-parts";
import { ForgottenSchema } from "@louver/contracts/flag/live-parts";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

type Parts = typeof LivePartsSchema.Type;

type List = typeof LiveListSchema.Type;

const { Changed, ProjectChanged, SegmentsChanged, SegmentsSnapshot, Snapshot } =
  LiveFlagsSchema.cases;

/** All flags and all segments that `recordingServer` has. */
export const snapshots = {
  flags: Snapshot.make({ flags: [flagOf(1)], version: "first flags" }),
  segments: SegmentsSnapshot.make({ segments: [], version: "no segments" }),
};

/** What `recordingServer` sends for a version that it knows. */
export const unchanged = {
  flags: Changed.make({ deleted: [], flags: [], version: "first flags" }),
  segments: SegmentsChanged.make({
    deleted: [],
    segments: [],
    version: "no segments",
  }),
};

const answer = ({ part, version }: Parts[number]) => {
  if (part === "project") {
    return ProjectChanged.make({ version: "first" });
  }

  if (version === snapshots[part].version) {
    return unchanged[part];
  }

  return version === undefined
    ? snapshots[part]
    : ForgottenSchema.make({ part });
};

/** A server that never ends a connection. It knows only the versions of `snapshots`. `loads` has the parts that somebody loaded, `requests` the parts that each connection asked for, and `connected` how many connections are open. */
export const recordingServer = () => {
  const connected = Ref.makeUnsafe(0);
  const loads = Ref.makeUnsafe(Arr.empty<List>());
  const requests = Ref.makeUnsafe(Arr.empty<Parts>());

  const server = {
    load: ({ part }: { readonly part: List }) =>
      Ref.update(loads, Arr.append(part)).pipe(Effect.as(snapshots[part])),
    watch: ({ parts }: { readonly parts: Parts }) =>
      Stream.fromIterable(parts).pipe(
        Stream.map(answer),
        Stream.concat(Stream.never),
        Stream.onStart(
          Effect.andThen(
            Ref.update(requests, Arr.append(parts)),
            Ref.update(connected, Num.increment)
          )
        ),
        Stream.ensuring(Ref.update(connected, Num.decrement))
      ),
  };

  return { connected, loads, requests, server };
};
