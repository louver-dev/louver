import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import * as Router from "effect/ui/Router";
import * as Subscription from "effect/ui/Subscription";

import { RightAddress } from "#dashboard/session/right-address.ts";
import { isFromAssistant } from "#dashboard/session/services/session.ts";

import { NextPage } from "./next-page.ts";

/**
 * Gets the next page ready while the person types. Start it once the form shows.
 *
 * It loads nothing for a person whom an assistant sent, because a consent or the assistant comes
 * next. It also loads nothing at an address where nobody can sign in.
 */
export const prepareNextPage = Subscription.make(
  "PrepareNextPage",
  Effect.gen(function* () {
    const loadNextPage = yield* NextPage;
    const rightAddress = yield* Effect.flatten(RightAddress);
    const router = yield* Router.Router;
    const [, query = ""] = Str.split(router.location().url, "?");

    if (Option.isNone(rightAddress) && !isFromAssistant(query)) {
      yield* loadNextPage;
    }
  }).pipe(Stream.fromEffectDrain)
);
