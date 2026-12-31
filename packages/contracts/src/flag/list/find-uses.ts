import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Struct from "effect/Struct";

import type { FlagOverviewSchema } from "#contracts/flag/overview.ts";
import { servingIn } from "#contracts/flag/serving.ts";
import { isMatch, isSearch } from "#contracts/list/search.ts";
import type { SegmentOverviewSchema } from "#contracts/segment/overview.ts";

import type { UsesQuestionSchema } from "./segment-uses.ts";

const byId = Fn.memoize(
  (flags: readonly (typeof FlagOverviewSchema.Type)[]) =>
    new Map(Arr.map(flags, (flag) => [flag.id, flag] as const))
);

/** The places of `SegmentUsesSchema`: these `flags`, in the order of the uses of the segment, by environment. */
export const findUses = (
  {
    environments,
    uses,
  }: Pick<typeof SegmentOverviewSchema.Type, "uses"> & {
    readonly environments: readonly Pick<
      (typeof SegmentOverviewSchema.Type)["environments"][number],
      "environmentId"
    >[];
  },
  flags: readonly (typeof FlagOverviewSchema.Type)[],
  {
    environmentId: only,
    onlyOn,
    query = "",
    rows,
  }: Pick<
    typeof UsesQuestionSchema.Type,
    "environmentId" | "onlyOn" | "query" | "rows"
  >
) => {
  const fits = isMatch(query);
  const known = byId(flags);

  const byPlace = Map.groupBy(uses, ({ environmentId }) => environmentId);

  return Arr.flatMap(environments, ({ environmentId }) => {
    if (only !== undefined && only !== environmentId) {
      return [];
    }

    const users = Arr.filter(
      Arr.flatMapNullishOr(byPlace.get(environmentId) ?? [], ({ flagId }) =>
        known.get(flagId)
      ),
      (flag) =>
        !onlyOn ||
        Arr.some(
          flag.environments,
          (environment) =>
            environment.on && environment.environmentId === environmentId
        )
    );

    const found = isSearch(query)
      ? Arr.filter(users, ({ key, name }) => fits(`${name} ${key}`))
      : users;

    return Arr.isReadonlyArrayEmpty(users)
      ? []
      : [
          {
            environmentId,
            count: found.length,
            total: users.length,
            flags: Arr.map(Arr.take(found, rows), (flag) => ({
              ...Struct.pick(flag, ["id", "key", "name"]),
              state: servingIn(flag, environmentId).state,
            })),
          },
        ];
  });
};
