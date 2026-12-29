import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";

/** What a live query has loaded. */
export interface Known<Item> {
  readonly items: readonly Item[];
  readonly version?: string | undefined;
}

/** What a live query has loaded, such as the flags of a project. */
export const liveItems = <Item, E>(
  result: AsyncResult.AsyncResult<Known<Item>, E>
) => AsyncResult.map(result, ({ items }) => items);

/** Whether the server refused the request of a query. If it could not be reached, that is not a refusal. */
export const isRefused = (
  result: AsyncResult.AsyncResult<unknown, { readonly _tag: string }>
) =>
  AsyncResult.error(result).pipe(
    Option.exists(({ _tag }) => _tag !== "UiRpcError")
  );

/** The live list without what it had before the server refused the project. */
export const allowedList = <A, E extends { readonly _tag: string }>(
  list: AsyncResult.AsyncResult<A, E>
) =>
  isRefused(list)
    ? AsyncResult.replacePrevious(
        list,
        Option.none<AsyncResult.AsyncResult<A, E>>()
      )
    : list;

/** Whether a live list is complete. Before that, and while the tab connects again, something new can be missing in it. */
export const hasArrived = (list: AsyncResult.AsyncResult<unknown, unknown>) =>
  AsyncResult.isSuccess(list) && !list.waiting;
