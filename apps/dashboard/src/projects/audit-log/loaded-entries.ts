import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Component from "effect/ui/Component";
import type * as Query from "effect/ui/Query";

import type { ListEntries } from "#dashboard/projects/queries/project/list-entries.ts";

import type { AuditRecord } from "./directory.ts";

/** What has loaded of the log so far. */
export type Entries = AsyncResult.AsyncResult<
  Component.InfiniteData<typeof ListEntries>,
  Query.Error<typeof ListEntries>
>;

const noEntries: readonly AuditRecord[] = [];

/** The entries that have loaded, the newest first. */
export const itemsOf = (entries: Entries) =>
  AsyncResult.value(entries).pipe(
    Option.map(({ items }) => items),
    Option.getOrElse(() => noEntries)
  );

/** What is known about older entries: whether there are more, or a page of them is on its way or failed. */
export const moreOf = (entries: Entries) =>
  AsyncResult.value(entries).pipe(
    Option.map(({ more }) => more._tag),
    Option.getOrElse(() => "End" as const)
  );

/** The id of the newest entry. */
export const newestOf = (entries: Entries) =>
  Fn.pipe(
    itemsOf(entries),
    Arr.head,
    Option.map(({ id }) => id)
  );
