import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Predicate from "effect/Predicate";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

const isLost = Schema.is(UiRpc.UiRpcError);

const backoff = Schedule.min([
  Schedule.exponential("1 second"),
  Schedule.spaced("30 seconds"),
]);

const endAfterFirst = <A, E, R>(connection: Stream.Stream<A, E, R>) =>
  Ref.make(false).pipe(
    Effect.map((hasSent) =>
      connection.pipe(
        Stream.onFirst(() => Ref.set(hasSent, true)),
        Stream.catchIf(Predicate.not(isLost), (reason) =>
          Ref.get(hasSent).pipe(
            Effect.map((isOpen) =>
              isOpen ? Stream.empty : Stream.fail(reason)
            ),
            Stream.unwrap
          )
        )
      )
    ),
    Stream.unwrap
  );

const visibilityOfPage = Stream.callback<boolean>(
  Effect.fnUntraced(function* (queue) {
    const visibility = yield* Query.Visibility;

    const offer = (isVisible: boolean) => {
      Queue.offerUnsafe(queue, isVisible);
    };

    yield* Effect.acquireRelease(
      Effect.sync(() => {
        offer(visibility.get());

        return visibility.subscribe(offer);
      }),
      (unsubscribe) => Effect.sync(unsubscribe)
    );
  })
).pipe(Stream.changes);

/**
 * Keeps a stream of `LiveClient` open while the page is visible, for a `Query.StreamService`.
 *
 * It connects again after a normal end, after an error, and after 35 seconds without a sign of
 * life. Each connection starts from the beginning, so the stream has to send everything first.
 * It fails if the server refuses a new connection, or if the very first connection is lost. An error
 * of the server on an open connection is only its end, because the same person can sign in again.
 */
export const keepConnected = <A, E, R>(
  connection: Stream.Stream<A, E | UiRpc.UiRpcError, R>
) =>
  Ref.make(false).pipe(
    Effect.map((hasStarted) => {
      const canRetry = Schedule.while(
        backoff,
        ({ input }: { readonly input: unknown }) =>
          isLost(input) ? Ref.get(hasStarted) : Effect.succeed(false)
      );

      const open = connection.pipe(
        Stream.timeoutOrElse({
          duration: "35 seconds",
          orElse: Fn.constant(
            Stream.fail(new UiRpc.UiRpcError({ kind: "TransportError" }))
          ),
        }),
        Stream.onFirst(() => Ref.set(hasStarted, true)),
        endAfterFirst,
        Stream.repeat(Schedule.spaced("1 second")),
        Stream.tapError((reason) =>
          isLost(reason) ? Query.reconnecting : Effect.void
        ),
        Stream.retry(canRetry)
      );

      return Stream.switchMap(visibilityOfPage, (isVisible) =>
        isVisible ? open : Stream.never
      );
    }),
    Stream.unwrap
  );
