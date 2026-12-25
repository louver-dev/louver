import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";

/** The last list that arrived, with the time of its arrival. Compare the times in the list with this time, so that the server and the browser render the same text. */
export const loadedList = <A, E>(
  result: AsyncResult.AsyncResult<readonly A[], E>
) =>
  (AsyncResult.isFailure(result)
    ? result.previousSuccess
    : Option.liftPredicate(result, AsyncResult.isSuccess)
  ).pipe(
    Option.map(({ timestamp, value }) => ({
      items: value,
      now: DateTime.toDateUtc(DateTime.makeUnsafe(timestamp)),
    }))
  );
