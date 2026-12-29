import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { isRefused, liveItems } from "../../api/known-items.ts";
import type { Known } from "../../api/known-items.ts";
import type { Flags } from "../../domain/live-flags.ts";

export type LiveFlags = AsyncResult.AsyncResult<
  Known<Flags[number]>,
  { readonly _tag: string }
>;

/** The flags of the live list, or only the `own` one of the page while the list is not there. */
export const listOrOwn = (list: LiveFlags, own: Option.Option<Flags[number]>) =>
  list.pipe(
    liveItems,
    AsyncResult.value,
    Option.getOrElse(() => Option.toArray(own))
  );

/** What the page of a flag keeps as its `own` flag when the live list changes. After a refusal that is nothing. */
export const ownFlag = (
  list: LiveFlags,
  own: Option.Option<Flags[number]>,
  flagKey: string
) =>
  isRefused(list)
    ? Option.none()
    : Arr.findFirst(listOrOwn(list, own), ({ key }) => key === flagKey);
