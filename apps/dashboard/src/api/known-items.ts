import * as AsyncResult from "effect/reactivity/AsyncResult";

/** Whether a live list is complete. Before that, and while the tab connects again, something new can be missing in it. */
export const hasArrived = (list: AsyncResult.AsyncResult<unknown, unknown>) =>
  AsyncResult.isSuccess(list) && !list.waiting;

/** The `version` of an answer that a page may not show, because it still has to ask the server. A person has just created what the question is about, for example. */
export const unasked = "unasked";

/** The `version` of an answer that no change of the project makes old, such as the one about a segment that is gone. */
export const everyVersion = "";
