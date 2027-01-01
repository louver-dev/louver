import {
  contextsLost,
  problemWithContexts,
} from "@louver/core/sdk/contexts-request";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FiberHandle from "effect/FiberHandle";
import * as Fn from "effect/Function";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";

/**
 * Tells a Louver server which attributes the users of the app have. The flags work without it, so an older server is no problem.
 *
 * @param request - The address, the SDK key and the description. Without a description, it sends nothing.
 * @returns `start` sends the description now and then each day, in the background. It does nothing if that runs already. After `stop`, it can start again. The log has each problem, but the same one only once until the server accepts the description.
 */
export const describeUsers = Effect.fnUntraced(function* ({
  description,
  key,
}: {
  readonly description:
    | { readonly body: string; readonly url: string }
    | undefined;
  readonly key: string;
}) {
  const client = yield* Layer.build(FetchHttpClient.layer).pipe(
    Effect.map(Context.get(HttpClient.HttpClient)),
    Effect.map(HttpClient.withScope)
  );

  const running = yield* FiberHandle.make();
  const reported = yield* Ref.make("");

  const report = Effect.fnUntraced(function* (
    message: string,
    cause?: unknown
  ) {
    const last = yield* Ref.getAndSet(reported, message);

    if (message !== "" && message !== last) {
      yield* Effect.logWarning(
        message,
        ...(cause === undefined ? [] : [cause])
      );
    }
  });

  const send = ({ body, url }: NonNullable<typeof description>) =>
    HttpClientRequest.put(url).pipe(
      HttpClientRequest.bearerToken(key),
      HttpClientRequest.bodyText(body, "application/json"),
      client.execute,
      Effect.scoped,
      Effect.timeout("30 seconds"),
      Effect.provideService(HttpClient.TracerDisabledWhen, Fn.constTrue),
      Effect.matchEffect({
        onFailure: (error) =>
          report(
            contextsLost,
            Cause.isTimeoutError(error) ? error : error.cause
          ),
        onSuccess: ({ status }) => report(problemWithContexts(status)),
      })
    );

  return {
    start: Option.fromNullishOr(description).pipe(
      Option.match({
        onNone: () => Effect.void,
        onSome: (known) =>
          send(known).pipe(
            Effect.repeat(Schedule.spaced("1 day")),
            FiberHandle.run(running, { onlyIfMissing: true })
          ),
      })
    ),
    stop: FiberHandle.clear(running),
  };
});
