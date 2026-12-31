import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { loadStatus } from "#dashboard/components/page-state/load.ts";

/** What a page has loaded of the rows of a list. `current` answers the question of the address, and `held` is the last answer that arrived. */
export interface LoadedRows<Answer> {
  readonly current: AsyncResult.AsyncResult<Answer, { readonly _tag: string }>;
  readonly held: AsyncResult.AsyncResult<Answer, { readonly _tag: string }>;
}

/** How far a list is with its question. With `answered` it shows the rows that the address asks for. */
export const AnswerSchema = Schema.Literals(["answered", "failed", "waiting"]);

/** What a page needs to know of an answer: the `question`, how many rows it `asked` for, and the `rows`. */
export interface Answered<Question> {
  readonly asked: number;
  readonly question: Question;
  readonly rows: readonly unknown[];
}

/** The answer whose rows the page shows: the one to the question of the address, or else the last one that arrived. */
export const shownIn = <Answer>({ current, held }: LoadedRows<Answer>) =>
  current.pipe(
    AsyncResult.value,
    Option.orElse(() => AsyncResult.value(held))
  );

/** The status of the rows. They stay `ready` while the next answer is on its way, and when it does not come. */
export const rowsStatus = (queries: LoadedRows<unknown>) =>
  Option.isSome(shownIn(queries)) ? "ready" : loadStatus(queries.current);
