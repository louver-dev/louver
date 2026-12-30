import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { hasArrived } from "#dashboard/api/known-items.ts";
import { DraftsMessage } from "#dashboard/flag-config/drafts/drafts.ts";

type ListMessage = ReturnType<typeof DraftsMessage.ArrivedList>;

/** What the drafts have to hear once all `items` of a shelf and the environments of the project are there. */
export const arrivedList = (
  { projectId, shelf }: Pick<ListMessage, "projectId" | "shelf">,
  lists: {
    readonly environments: AsyncResult.AsyncResult<
      readonly { readonly id: ListMessage["environmentIds"][number] }[],
      unknown
    >;
    readonly items: AsyncResult.AsyncResult<
      readonly { readonly id: ListMessage["ids"][number] }[],
      unknown
    >;
  }
) =>
  Option.all({
    environments: AsyncResult.value(lists.environments),
    items: AsyncResult.value(lists.items).pipe(
      Option.filter(() => hasArrived(lists.items))
    ),
  }).pipe(
    Option.map(({ environments, items }) =>
      DraftsMessage.ArrivedList({
        environmentIds: Arr.map(environments, ({ id }) => id),
        ids: Arr.map(items, ({ id }) => id),
        projectId,
        shelf,
      })
    )
  );
