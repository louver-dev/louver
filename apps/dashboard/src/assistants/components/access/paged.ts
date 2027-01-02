import { queryOf } from "@louver/contracts/list/question";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import type { Subject } from "#dashboard/assistants/subject.ts";
import { shownIn } from "#dashboard/projects/queries/paged/loaded.ts";
import type { LoadedRows } from "#dashboard/projects/queries/paged/loaded.ts";
import { pagedRows } from "#dashboard/projects/queries/paged/rows.ts";
import type { AccessKindSchema } from "#dashboard/projects/queries/project/list-access.ts";
import { ListAccess } from "#dashboard/projects/queries/project/list-access.ts";
import type { AppRoute } from "#dashboard/routes.ts";

/** `pagedRows` for the assistants or the tokens of the user. */
export const pagedAccess = pagedRows({
  query: ListAccess,
  questionOf: ({
    props: { kind, route },
  }: {
    readonly props: {
      readonly kind: typeof AccessKindSchema.Type;
      readonly route: ReturnType<typeof AppRoute.Assistants>;
    };
  }) => Option.some({ kind, query: queryOf(route.search[kind]) }),
});

const arrivedAt = (result: AsyncResult.AsyncResult<unknown, unknown>) =>
  (AsyncResult.isFailure(result)
    ? result.previousSuccess
    : Option.liftPredicate(result, AsyncResult.isSuccess)
  ).pipe(Option.map(({ timestamp }) => timestamp));

/** When the rows that the page shows arrived, in milliseconds. It is 0 while there are none. */
export const loadedAt = ({ current, held }: LoadedRows<unknown>) =>
  arrivedAt(current).pipe(
    Option.orElse(() => arrivedAt(held)),
    Option.getOrElse(() => 0)
  );

/** Whether the page shows a row with this `id`. */
export const hasRow = (
  queries: LoadedRows<{ readonly rows: readonly { readonly id: string }[] }>,
  { id }: typeof Subject.Type
) =>
  shownIn(queries).pipe(
    Option.exists(({ rows }) => Arr.some(rows, (row) => row.id === id))
  );
