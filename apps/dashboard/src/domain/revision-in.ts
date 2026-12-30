import type { EnvironmentId } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

/** The revision of the configuration of a flag or a segment in an environment. It is 0 until somebody configures it there. */
export const revisionIn = (
  {
    environments,
  }: {
    readonly environments: readonly {
      readonly environmentId: EnvironmentId;
      readonly revision: number;
    }[];
  },
  environmentId: EnvironmentId
) =>
  Arr.findFirst(
    environments,
    (environment) => environment.environmentId === environmentId
  ).pipe(
    Option.map(({ revision }) => revision),
    Option.getOrElse(() => 0)
  );
