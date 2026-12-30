import type { ExistingQuestionSchema } from "@louver/contracts/flag/list/existing";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import * as Arr from "effect/Array";
import * as HashMap from "effect/HashMap";
import * as HashSet from "effect/HashSet";
import * as Option from "effect/Option";

/** The places whose flag is one of these `flags`, and whose environment is still in the project. */
export const existingPlaces = (
  flags: readonly (typeof FlagOverviewSchema.Type)[],
  places: (typeof ExistingQuestionSchema.Type)["places"]
) => {
  const wanted = HashSet.fromIterable(Arr.map(places, ({ flagId }) => flagId));

  const known = HashMap.fromIterable(
    Arr.map(
      Arr.filter(flags, ({ id }) => HashSet.has(wanted, id)),
      ({ environments, id }) => [id, environments] as const
    )
  );

  return Arr.filter(places, ({ environmentId, flagId }) =>
    Option.exists(
      HashMap.get(known, flagId),
      Arr.some((own) => own.environmentId === environmentId)
    )
  );
};
