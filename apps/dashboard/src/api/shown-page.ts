import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { loadStatus } from "#dashboard/components/page-state/load.ts";

export type LoadedResult<A> = AsyncResult.AsyncResult<
  A,
  { readonly _tag: string }
>;

/** What a page of a list has loaded. `current` answers the question of the address, and `held` is the last answer that arrived. Both questions need `dropPrevious`, so that neither has an answer to another question. */
export interface LoadedPage<A> {
  readonly current: LoadedResult<A>;
  readonly held: LoadedResult<A>;
}

/** What to show of a list: the answer for the address, or the last one while that is not there. */
export const shownPage = <A>({ current, held }: LoadedPage<A>) =>
  current.pipe(
    AsyncResult.value,
    Option.orElse(() => AsyncResult.value(held))
  );

/** Whether a page has something to show. A question that fails later does not take the last answer away. */
export const shownStatus = <A>(loaded: LoadedPage<A>) =>
  Option.isSome(shownPage(loaded)) ? "ready" : loadStatus(loaded.current);
