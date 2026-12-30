import { EntityKeySchema } from "@louver/contracts/key";
import type { EntityKey } from "@louver/contracts/key";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { withoutFilters } from "../../domain/filters.ts";
import { environmentAt } from "../../projects/environment-at.ts";
import { AppRoute, flagRoute } from "../../routes.ts";
import type { WorkspaceRoute } from "../../routes.ts";

const isKey = Schema.is(EntityKeySchema);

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

/** Where a result of the search leads: to the flag with the key `value`, or to all results in the list if the value is not a key. */
export const resultRoute = (
  value: string,
  options: {
    readonly environments: Parameters<typeof searchTarget>[0];
    readonly projectKey: EntityKey;
    readonly query: string;
    readonly route: typeof WorkspaceRoute.Type;
  }
) => {
  const { environments, projectKey, query, route } = options;
  const { search } = searchTarget(environments, route);

  return isKey(value)
    ? flagRoute({ projectKey, search, flagKey: value })
    : AppRoute.Flags({
        params: { projectKey },
        search: {
          ...search,
          ...withoutFilters,
          query,
          group: "auto",
          sort: ["", "auto"],
        },
      });
};

/** Whether an answer to the search belongs to the text `query`. */
export const isFor =
  (query: string) =>
  ({ query: asked }: { readonly query: string }) =>
    asked === Str.trim(query);
