import type { Forbidden } from "@louver/contracts/project/access";
import type {
  KeyDeletionSchema,
  PlacesChanged,
  PlacesSchema,
} from "@louver/contracts/ruleset/key-places";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";

import type { HandlersOf } from "#test/setup/louver/calls.ts";

export interface ContextKeysStart {
  /** How each deletion of a key ends. Without it, the key is gone. */
  readonly deletion?: Effect.Effect<
    typeof KeyDeletionSchema.Type,
    Forbidden | PlacesChanged
  >;
  /** Where each key is. Without it, no key is anywhere. */
  readonly places?: Effect.Effect<
    typeof PlacesSchema.Type,
    Forbidden | PlacesChanged
  >;
  /** Where each key is after the first deletion. Without it, no key is anywhere. */
  readonly placesAfter?: ContextKeysStart["places"];
}

/** A search that finds nothing. */
export const noPlaces: typeof PlacesSchema.Type = {
  attributes: [],
  similar: [],
  state: "1",
  texts: [],
  things: [],
};

export const startContextKeys = Effect.fnUntraced(function* ({
  deletion = Effect.succeed({ isGone: true }),
  places = Effect.succeed(noPlaces),
  placesAfter = Effect.succeed(noPlaces),
}: ContextKeysStart) {
  const now = yield* Ref.make(places);

  return {
    "contextKeys.delete": () =>
      Effect.andThen(Ref.set(now, placesAfter), deletion),
    "contextKeys.search": () => Ref.get(now).pipe(Effect.flatten),
  } satisfies HandlersOf<"contextKeys">;
});
