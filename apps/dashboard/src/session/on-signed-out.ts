import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";

/** For `onChange` of a query: sends the message when the query says that the session is over. */
export const onSignedOut =
  <M>(message: () => M) =>
  <A, E extends { readonly _tag: string }>(
    result: AsyncResult.AsyncResult<A, E>
  ) =>
    AsyncResult.error(result).pipe(
      Option.filter(({ _tag }) => _tag === "Unauthorized" && !result.waiting),
      Option.map(message),
      Option.getOrUndefined
    );
