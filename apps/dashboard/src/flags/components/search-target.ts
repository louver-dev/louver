import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { environmentAt } from "../../projects/environment-at.ts";
import { AppRoute } from "../../routes.ts";
import type { WorkspaceRoute } from "../../routes.ts";

/** The environment whose states the search shows on the page `route`, and the part of the address that leads there. */
export const searchTarget = (
  environments: readonly (typeof EnvironmentSchema.Type)[],
  route: typeof WorkspaceRoute.Type
) => {
  const env = AppRoute.isAnyOf(["Flag", "Segment", "Segments"])(route)
    ? route.search.env
    : undefined;

  const environment = environmentAt(environments, env).pipe(
    Option.orElse(() => Arr.head(environments))
  );

  return {
    environment,
    search: environment.pipe(
      Option.filter(() => env !== undefined),
      Option.map(({ key }) => ({ env: key })),
      Option.getOrElse(() => ({}))
    ),
  };
};
