import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";

import { Refusal, SessionNews } from "#dashboard/api/session-news.ts";

/** Sends `message` each time that the server refuses a request, because nobody is signed in. */
export const hearRefused = <M>(message: () => M) =>
  Subscription.make(
    "HearRefused",
    Effect.map(SessionNews, ({ refused }) =>
      refused.pipe(Stream.filter(Refusal.guards.Session), Stream.map(message))
    ).pipe(Stream.unwrap)
  );
