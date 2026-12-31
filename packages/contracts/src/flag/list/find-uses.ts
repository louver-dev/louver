import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Struct from "effect/Struct";

import type { FlagOverviewSchema } from "#contracts/flag/overview.ts";
import { servingIn } from "#contracts/flag/serving.ts";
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
    rows,
  }: Pick<typeof UsesQuestionSchema.Type, "environmentId" | "onlyOn" | "rows">
) => {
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

    return Arr.isReadonlyArrayEmpty(users)
      ? []
      : [
          {
            environmentId,
            count: users.length,
            flags: Arr.map(Arr.take(users, rows), (flag) => ({
              ...Struct.pick(flag, ["id", "key", "name"]),
              state: servingIn(flag, environmentId).state,
            })),
          },
        ];
  });
};
