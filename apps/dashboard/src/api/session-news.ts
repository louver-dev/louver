import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Stream from "effect/Stream";

/**
 * Every client of the server reports here when the server refuses a request because nobody is signed
 * in. The workspace then leads to the sign-in, so a query or a change does not have to look for the
 * end of the session itself. Without `sessionNews`, nobody hears a report.
 */
export const SessionNews = Context.Reference<{
  /** One element for each report. */
  readonly refused: Stream.Stream<"refused">;
  readonly report: Effect.Effect<void>;
}>("@louver/dashboard/api/session-news/SessionNews", {
  defaultValue: () => ({ refused: Stream.empty, report: Effect.void }),
});

/** Brings the reports of all clients in this tab to the workspace. */
export const sessionNews = Layer.effect(
  SessionNews,
  PubSub.sliding<"refused">(1).pipe(
    Effect.map((news) => ({
      refused: Stream.fromPubSub(news),
      report: PubSub.publish(news, "refused").pipe(Effect.asVoid),
    }))
  )
);
