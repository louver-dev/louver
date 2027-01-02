import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";

/** Whether a list has loaded, and no newer one is on its way. Before that, something new can be missing in it. */
export const hasArrived = (list: AsyncResult.AsyncResult<unknown, unknown>) =>
  AsyncResult.isSuccess(list) && !list.waiting;

/** The last answer of a query with its time, also if a newer request failed. */
export const lastAnswer = <A, E>(result: AsyncResult.AsyncResult<A, E>) =>
  AsyncResult.isFailure(result)
    ? result.previousSuccess
    : Option.liftPredicate(result, AsyncResult.isSuccess);

/** The `version` of an answer that a page may not show, because it still has to ask the server. A person has just created what the question is about, for example. */
export const unasked = "unasked";

/** The `version` of an answer that no change of the project makes old, such as the one about a segment that is gone. */
export const everyVersion = "";
