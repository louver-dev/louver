import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";

/**
 * Sends a request with `fetch`. When the scope closes, it cancels the answer, also one that comes later. It does not wait for that, because it could take forever.
 *
 * @param request - Sends the request.
 * @param onError - Makes the error for a connection that breaks.
 * @returns The status and the bytes of the answer.
 */
export const openAnswer = Effect.fnUntraced(function* <E, R>(
  request: Effect.Effect<Response, E, R>,
  onError: (cause: unknown) => E
) {
  const sent = yield* Effect.acquireRelease(
    Effect.forkDetach(request, { startImmediately: true }),
    (answer) =>
      Fiber.join(answer).pipe(
        Effect.flatMap(({ body }) =>
          Effect.tryPromise({
            catch: onError,
            try: () => body?.cancel() ?? Promise.resolve(),
          })
        ),
        Effect.ignore,
        Effect.forkDetach({ startImmediately: true })
      )
  );

  const { body, status } = yield* Fiber.join(sent);

  return {
    bytes:
      body === null
        ? Stream.empty
        : Stream.fromReadableStream({
            onError,
            evaluate: () => body,
            releaseLockOnEnd: true,
          }),
    status,
  };
});
