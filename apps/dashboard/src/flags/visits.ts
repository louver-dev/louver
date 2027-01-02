import { EntityKeySchema } from "@louver/contracts/key";
import type { EntityKey } from "@louver/contracts/key";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Component from "effect/ui/Component";
import * as UiSchema from "effect/ui/UiSchema";

import { ListSearchSchema } from "#dashboard/domain/list-search.ts";
import { ItemRoute } from "#dashboard/flag-config/page-address.ts";
import { AppRoute, WorkspaceRoute } from "#dashboard/routes.ts";

const Message = UiSchema.TaggedEnum({ ChangedRoute: {} });

const lastList = <S extends Schema.Constraint>(search: S) =>
  Schema.Option(Schema.Struct({ projectKey: EntityKeySchema, search }));

export const VisitsSchema = Schema.Struct({
  flags: Schema.Array(EntityKeySchema),
  list: ListSearchSchema.pipe(Schema.toType, lastList),
  segments: lastList(Schema.Struct({ query: Schema.String })),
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
        search: Struct.pick(route.search, ["query"]),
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

const searchIn = <Search>(
  last: Option.Option<{
    readonly projectKey: EntityKey;
    readonly search: Search;
  }>,
  projectKey: EntityKey
) =>
  last.pipe(
    Option.filter((list) => list.projectKey === projectKey),
    Option.map(({ search }) => search),
    Option.getOrUndefined
  );

/** The address that leads from the page of a flag or a segment back to the list as it was, in the same environment. */
export const listHref = (
  visits: typeof VisitsSchema.Type,
  route: typeof ItemRoute.Type
) =>
  ItemRoute.match(route, {
    Flag: ({ params, search }) =>
      AppRoute.Flags.href({
        params: Struct.pick(params, ["projectKey"]),
        search: {
          ...searchIn(visits.list, params.projectKey),
          ...Struct.pick(search, ["env"]),
        },
      }),
    Segment: ({ params, search }) =>
      AppRoute.Segments.href({
        params: Struct.pick(params, ["projectKey"]),
        search: {
          query: "",
          ...searchIn(visits.segments, params.projectKey),
          ...Struct.pick(search, ["env"]),
        },
      }),
  });
