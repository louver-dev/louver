import * as Arr from "effect/Array";
import * as MutableHashMap from "effect/MutableHashMap";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import type { ProjectId } from "#contracts/id.ts";
import { ProjectSchema } from "#contracts/project/project.ts";
import type { AccessLimits } from "#contracts/user/access-limits.ts";

/** What the chosen projects of an assistant or an access token are for its user. A project that the user cannot see does not count. */
export const ReachSchema = Schema.Struct({
  /** How many of them the user can see. */
  count: Schema.Natural,
  /** The project, if it is only one. */
  only: Schema.optionalKey(
    Schema.Struct({
      ...Struct.pick(ProjectSchema.fields, ["key", "name"]),
      /** Whether the user sees another project with the same name. */
      isNameShared: Schema.Boolean,
    })
  ),
});

/** Finds out what limits reach, for a user who sees these `projects`. Nothing comes back for limits without chosen projects. */
export const reachIn = (projects: readonly (typeof ProjectSchema.Type)[]) => {
  const byId = MutableHashMap.fromIterable(
    Arr.map(projects, (project) => [project.id, project] as const)
  );

  const isNameShared = (wanted: string) =>
    Arr.countBy(projects, ({ name }) => name === wanted) > 1;

  const reachOf = (ids: readonly ProjectId[]) => {
    const seen = Arr.flatMap(Arr.dedupe(ids), (id) =>
      byId.pipe(MutableHashMap.get(id), Option.toArray)
    );

    const [first] = seen;

    if (first === undefined || seen.length > 1) {
      return { count: seen.length } satisfies typeof ReachSchema.Type;
    }

    const { key, name } = first;

    return {
      count: 1,
      only: { isNameShared: isNameShared(name), key, name },
    } satisfies typeof ReachSchema.Type;
  };

  return ({ projects: chosen }: AccessLimits) =>
    chosen === "all" ? Option.none() : Option.some(reachOf(chosen));
};
