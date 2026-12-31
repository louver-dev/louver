import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestHost from "effect/ui/testing/TestHost";

import { segmentOf } from "#test/setup/louver/segments/known.ts";
import { ServerCalls } from "#test/setup/louver/server-mood.ts";
import { released } from "#test/setup/new-checkout.ts";

/** A second segment, for a flag that asks for more than the first one. */
export const staff = segmentOf(2, {
  key: EntityKeySchema.make("staff"),
  name: NameSchema.make("Our staff"),
});

/** The configuration of a flag that is on for the staff. */
export const forStaff = {
  ...released,
  rules: [
    {
      conditions: [
        { negate: false, segment: staff.key, type: "segment" as const },
      ],
      id: "r1",
      serve: { type: "variant" as const, variant: "on" },
    },
  ],
};

/** The calls for the segments in rules that the page makes because of a `change`. */
export const askedAfter = Effect.fnUntraced(function* <A, E, R>(
  change: Effect.Effect<A, E, R>
) {
  const calls = yield* ServerCalls;

  yield* TestHost.settle;

  yield* Ref.set(calls, []);

  yield* change;

  yield* TestHost.settle;

  const asked = yield* Ref.get(calls);

  return Arr.filter(asked, (call) => call === "segments.byKeys");
});
