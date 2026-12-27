import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type { LivePartsSchema } from "@louver/contracts/flag/live";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import { flagOf } from "../overview.ts";

/** A server that never ends a connection. `requests` has the parts that each connection asked for, and `connected` how many connections are open. */
export const recordingServer = () => {
  const requests = Ref.makeUnsafe(Arr.empty<typeof LivePartsSchema.Type>());
  const connected = Ref.makeUnsafe(0);

  const answers = {
    flags: LiveFlagsSchema.cases.Snapshot.make({
      flags: [flagOf(1)],
      version: "first flags",
    }),
    segments: LiveFlagsSchema.cases.SegmentsSnapshot.make({
      segments: [],
      version: "no segments",
    }),
  };

  const server = ({ parts }: { readonly parts: typeof LivePartsSchema.Type }) =>
    Stream.fromIterable(parts).pipe(
      Stream.map(({ part }) => answers[part]),
      Stream.concat(Stream.never),
      Stream.onStart(
        Effect.andThen(
          Ref.update(requests, Arr.append(parts)),
          Ref.update(connected, Num.increment)
        )
      ),
      Stream.ensuring(Ref.update(connected, Num.decrement))
    );

  return { connected, requests, server };
};
