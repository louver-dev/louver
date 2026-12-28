import { ChangeSignal } from "@louver/db/change-signal";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

/** A signal that tells a reader about no change. */
export const loseSignals = Layer.succeed(ChangeSignal, {
  announce: () => Effect.void,
  changes: () => Stream.make(undefined),
});
