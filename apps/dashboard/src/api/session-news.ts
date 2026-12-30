import { ProjectIdSchema } from "@louver/contracts/id";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Stream from "effect/Stream";
import * as UiSchema from "effect/ui/UiSchema";

/** What the server refuses: every request because nobody is signed in, or each one for a project that the person cannot see. */
export const Refusal = UiSchema.TaggedEnum({
  Project: { projectId: ProjectIdSchema },
  Session: {},
});

/**
 * Every client of the server reports here what the server refuses. The workspace then leads to the
 * sign-in, or closes the page of the project. So a query or a change does not have to look for the
 * end of the session or of the access itself. Without `sessionNews`, nobody hears a report.
 */
export const SessionNews = Context.Reference<{
  /** One element for each report. */
  readonly refused: Stream.Stream<typeof Refusal.Type>;
  readonly report: (refusal: typeof Refusal.Type) => Effect.Effect<void>;
}>("@louver/dashboard/api/session-news/SessionNews", {
  defaultValue: () => ({ refused: Stream.empty, report: () => Effect.void }),
});

/** Brings the reports of all clients in this tab to the workspace. */
export const sessionNews = Layer.effect(
  SessionNews,
  PubSub.unbounded<typeof Refusal.Type>().pipe(
    Effect.map((news) => ({
      refused: Stream.fromPubSub(news),
      report: (refusal) => PubSub.publish(news, refusal).pipe(Effect.asVoid),
    }))
  )
);
