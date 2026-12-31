import type { EnvironmentId } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import type { EntityKey } from "@louver/contracts/key";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

/** What the address of a page says about its environment. */
export const LinkSearchSchema = Schema.Struct({
  env: Schema.optionalKey(EntityKeySchema),
});

/** The environment with the key from the address. Without a key it is the first one of the project. */
export const environmentAt = (
  environments: readonly (typeof EnvironmentSchema.Type)[],
  key: EntityKey | undefined
) =>
  key === undefined
    ? Arr.head(environments)
    : Arr.findFirst(environments, (environment) => environment.key === key);

/**
 * The environment whose rows are on the page of a list, and the `linkSearch` for the links in them.
 * `current` is the environment of the address. Until its rows are there, the rows of another one stay,
 * and the links lead to that one.
 */
export const shownPlace = (
  shownId: EnvironmentId | undefined,
  {
    current,
    environments,
    search,
  }: {
    readonly current: typeof EnvironmentSchema.Type;
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly search: typeof LinkSearchSchema.Type;
  }
) =>
  Arr.findFirst(
    environments,
    ({ id }) => id === shownId && id !== current.id
  ).pipe(
    Option.match({
      onNone: () => ({
        environment: current,
        linkSearch: Struct.pick(search, ["env"]),
      }),
      onSome: (environment) => ({
        environment,
        linkSearch: { env: environment.key },
      }),
    })
  );
