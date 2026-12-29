import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import * as Arr from "effect/Array";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { hasArrived, isRefused } from "../../api/known-items.ts";
import type { QueryResult } from "../../components/page-state/load.ts";

/**
 * How much the page knows about the flags that use a segment.
 *
 * - `all`: every flag.
 * - `some`: others can be missing, because the flags load or because a use arrived before its flag.
 * - `last`: it had all, and connects again. They can stay in sight, but nobody should decide by them.
 * - `failed`: they did not load, and the page tries again by itself.
 * - `retrying`: they load again after that.
 * - `refused`: the server refused the project. Only the person can try again.
 */
export const KnownUsesSchema = Schema.Literals([
  "all",
  "failed",
  "last",
  "refused",
  "retrying",
  "some",
]);

/** What the live lists of a project say about the flags that use its segments. `hadAll` is whether both were complete before. */
export const knownUses = (
  lists: Readonly<Record<"flags" | "segments", QueryResult>>,
  hadAll: boolean
) => {
  const both = [lists.flags, lists.segments];

  if (Arr.every(both, (list) => hasArrived(list))) {
    return "all";
  }

  const failed = Arr.filter(both, (list) => AsyncResult.isFailure(list));

  if (Arr.isReadonlyArrayEmpty(failed)) {
    return hadAll ? "last" : "some";
  }

  if (Arr.some(failed, ({ waiting }) => waiting)) {
    return "retrying";
  }

  return Arr.some(failed, (list) => isRefused(list)) ? "refused" : "failed";
};

/** Changes `known` to `some` while a flag of these `uses` is not in the list yet. A new use can arrive before its flag. */
export const knownWith = (
  known: typeof KnownUsesSchema.Type,
  uses: (typeof SegmentOverviewSchema.Type)["uses"],
  flags: readonly Pick<typeof FlagOverviewSchema.Type, "id">[]
) =>
  (known === "all" || known === "last") &&
  Arr.some(uses, ({ flagId }) => !Arr.some(flags, ({ id }) => id === flagId))
    ? "some"
    : known;
