import type { EntityKey } from "@louver/contracts/key";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";

/** The environment with the key from the address. Without a key it is the first one of the project. */
export const environmentAt = (
  environments: readonly (typeof EnvironmentSchema.Type)[],
  key: EntityKey | undefined
) =>
  key === undefined
    ? Arr.head(environments)
    : Arr.findFirst(environments, (environment) => environment.key === key);
