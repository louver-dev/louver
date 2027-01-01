import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";

/** An unexpected error of the server. Its log has the details under the `requestId`. `isChange` says that the person wanted to change something, and that the page did not only load its data. */
export const ServerErrorSchema = Schema.TaggedStruct("ServerError", {
  isChange: Schema.Boolean,
  requestId: Schema.String,
});

/**
 * Every client of the server reports here the ID of each request that ended with an unexpected error.
 * `retry` says that the person wants to load data again. In `all`, that is a `none`. Without
 * `serverErrorNews`, nobody hears a report.
 */
export const ServerErrorNews = Context.Reference<{
  readonly all: Stream.Stream<Option.Option<typeof ServerErrorSchema.Type>>;
  readonly report: (requestId: string) => Effect.Effect<void>;
  readonly retry: Effect.Effect<void>;
}>("@louver/dashboard/api/server-error-news/ServerErrorNews", {
  defaultValue: () => ({
    all: Stream.empty,
    report: () => Effect.void,
    retry: Effect.void,
  }),
});

const IsChange = Context.Reference<boolean>(
  "@louver/dashboard/api/server-error-news/IsChange",
  { defaultValue: () => false }
);

/** Marks a call as a change that the person wants. An error of the server is then reported with `isChange`. */
export const asChange = Effect.provideService(IsChange, true);

/** Sends a message for each error of the server, and one without an error when the person wants to load data again. */
export const hearServerErrors = <M>(
  message: (error: Option.Option<typeof ServerErrorSchema.Type>) => M
) =>
  Subscription.make(
    "HearServerErrors",
    Effect.map(ServerErrorNews, ({ all }) => Stream.map(all, message)).pipe(
      Stream.unwrap
    )
  );

/** Brings the reports of all clients in this tab to the person. The first one is about the request for the page itself, if that had an error. */
export const serverErrorNews = (
  requestOfPage: Option.Option<string> = Option.none()
) =>
  Layer.effect(
    ServerErrorNews,
    PubSub.unbounded<Option.Option<typeof ServerErrorSchema.Type>>().pipe(
      Effect.map((news) => {
        const ofPage = Option.map(requestOfPage, (requestId) =>
          ServerErrorSchema.make({ requestId, isChange: false })
        );

        return {
          all: Stream.fromPubSub(news).pipe(
            Stream.prepend(Option.isSome(ofPage) ? [ofPage] : [])
          ),
          report: Effect.fnUntraced(function* (requestId) {
            const isChange = yield* IsChange;

            yield* PubSub.publish(
              news,
              Option.some(ServerErrorSchema.make({ isChange, requestId }))
            );
          }),
          retry: PubSub.publish(news, Option.none()).pipe(Effect.asVoid),
        };
      })
    )
  );
