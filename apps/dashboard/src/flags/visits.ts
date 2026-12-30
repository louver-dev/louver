import { EntityKeySchema } from "@louver/contracts/key";
import type { EntityKey } from "@louver/contracts/key";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as UiSchema from "effect/ui/UiSchema";

import { ListSearchSchema } from "#dashboard/domain/list-search.ts";
import { AppRoute, WorkspaceRoute } from "#dashboard/routes.ts";

const Message = UiSchema.TaggedEnum({ ChangedRoute: {} });

const LastListSchema = Schema.Option(
  Schema.Struct({
    projectKey: EntityKeySchema,
    search: Schema.toType(ListSearchSchema),
  })
);

export const VisitsSchema = Schema.Struct({
  flags: Schema.Array(EntityKeySchema),
  list: LastListSchema,
  segments: Schema.Option(
    Schema.Struct({ projectKey: EntityKeySchema, query: Schema.String })
  ),
});

type Route = typeof WorkspaceRoute.Type | undefined;

const isFlag = Schema.is(AppRoute.subset(["Flag"]));
const isFlags = Schema.is(AppRoute.subset(["Flags"]));
const isSegments = Schema.is(AppRoute.subset(["Segments"]));

const listAt = (route: Route) =>
  isFlags(route)
    ? Option.some({
        projectKey: route.params.projectKey,
        search: route.search,
      })
    : Option.none();

const segmentsAt = (route: Route) =>
  isSegments(route)
    ? Option.some({
        projectKey: route.params.projectKey,
        query: route.search.query,
      })
    : Option.none();

const flagAt = (route: Route) => (isFlag(route) ? [route.params.flagKey] : []);

/**
 * Remembers where a person was: the flag `list` as they saw it last, with its search and filters, and
 * the keys of the `flags` that they opened, the last one first. `segments` is the list of the
 * segments with its search.
 */
export const Visits = Component.define({
  message: Message,
  model: VisitsSchema,
  name: "Visits",
  props: Schema.Struct({ route: Schema.optional(WorkspaceRoute) }),
  restore: false,
  shares: { value: ({ model }) => model },
}).make({
  init: ({ props }) => ({
    flags: flagAt(props.route),
    list: listAt(props.route),
    segments: segmentsAt(props.route),
  }),
  onPropsChange: (props, previous) =>
    props.route === previous.route ? undefined : Message.ChangedRoute(),
  update: {
    ChangedRoute: (state) => {
      const { route } = state.props;

      return state.evolve({
        flags: (flags) => Arr.dedupe([...flagAt(route), ...flags]),
        list: (list) => Option.orElse(listAt(route), () => list),
        segments: (list) => Option.orElse(segmentsAt(route), () => list),
      });
    },
  },
});

/** The address that leads from a flag back to the list as it was, in the environment `env`. */
export const listHref = (
  { list: last }: typeof VisitsSchema.Type,
  options: {
    readonly env?: EntityKey | undefined;
    readonly projectKey: EntityKey;
  }
) => {
  const { env, projectKey } = options;
  const environment = env === undefined ? {} : { env };

  return Option.filter(last, (list) => list.projectKey === projectKey).pipe(
    Option.match({
      onNone: () =>
        AppRoute.Flags.href({ params: { projectKey }, search: environment }),
      onSome: ({ search }) =>
        AppRoute.Flags.href({
          params: { projectKey },
          search: { ...search, ...environment },
        }),
    })
  );
};
