import { isSearch } from "@louver/contracts/flag/search";
import { EntityKeySchema } from "@louver/contracts/key";
import type { EntityKey } from "@louver/contracts/key";
import { queryOf } from "@louver/contracts/list/question";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { ProjectSchema } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import type * as Query from "effect/ui/Query";

import { withoutFilters } from "#dashboard/domain/filters.ts";
import { environmentAt } from "#dashboard/projects/environment-at.ts";
import type { FindFlags } from "#dashboard/projects/queries/flags/find-flags.ts";
import type { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { AppRoute, flagRoute } from "#dashboard/routes.ts";
import type { WorkspaceRoute } from "#dashboard/routes.ts";

const isKey = Schema.is(EntityKeySchema);

const searchTarget = (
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

/** Where a person opened the search: the key of the flag on the page, and the ones that they opened before. */
export const PlaceSchema = Schema.Struct({
  current: Schema.optionalKey(EntityKeySchema),
  opened: Schema.Array(EntityKeySchema),
});

/** What to ask the server for a text. Before the person has opened the search, there is no `place` and nothing to ask. */
export const hitsQuestion = (
  {
    environments,
  }: {
    readonly environments: Query.Result<typeof ListEnvironments>;
  },
  options: Pick<typeof FindFlags.args.Type, "language" | "query"> & {
    readonly place: typeof PlaceSchema.Type | undefined;
    readonly project: typeof ProjectSchema.Type;
    readonly route: typeof WorkspaceRoute.Type;
  }
) => {
  const { language, place, project, query, route } = options;

  return Option.all({
    known: AsyncResult.value(environments),
    place: Option.fromUndefinedOr(place),
  }).pipe(
    Option.flatMap(({ known, place: { current, opened } }) =>
      Option.map(searchTarget(known, route).environment, ({ id }) => ({
        ...(current !== undefined && { current }),
        environmentId: id,
        language,
        opened: isSearch(query) ? [] : opened,
        projectId: project.id,
        query: queryOf(query),
      }))
    ),
    Option.getOrUndefined
  );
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
    asked === queryOf(query);
