import { FoundFlagSchema } from "@louver/contracts/flag/by-key";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import type * as Query from "effect/ui/Query";

import { hasArrived, unasked } from "#dashboard/api/known-items.ts";
import {
  loadStatus,
  withoutValue,
} from "#dashboard/components/page-state/load.ts";
import type { GetFlag } from "#dashboard/projects/queries/flags/get-flag.ts";

/** What the page of a flag has: the result of `GetFlag`, and the flag that it kept. */
export interface LoadedFlag {
  readonly flag: Query.Result<typeof GetFlag>;
  /** What the page had when the person left it. */
  readonly own: Option.Option<typeof FoundFlagSchema.Type>;
}

const isFlag = Schema.is(FoundFlagSchema);

/** What a page shows for its flag: what the server says, or the flag from before until it does. */
export const knownFlag = ({ flag, own }: LoadedFlag) =>
  flag.pipe(
    AsyncResult.value,
    Option.orElse(() => own)
  );

/** Whether the page of a flag has something to show. */
export const flagStatus = (loaded: LoadedFlag) =>
  Option.isSome(knownFlag(loaded)) ? "ready" : loadStatus(loaded.flag);

/** How the question about the flag goes. With `ready`, the server has said whether the flag exists. */
export const answerStatus = (flag: LoadedFlag["flag"]) => {
  if (flag.waiting) {
    return "loading";
  }

  const isUnasked = flag.pipe(
    AsyncResult.value,
    Option.exists(({ version }) => version === unasked)
  );

  return loadStatus(isUnasked ? withoutValue(flag) : flag);
};

/** The flag that a page keeps when an answer arrives. */
export const keptFlag = ({ flag, own }: LoadedFlag) =>
  hasArrived(flag) ? flag.pipe(AsyncResult.value, Option.filter(isFlag)) : own;
