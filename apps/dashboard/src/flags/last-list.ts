import { EntityKeySchema } from "@louver/contracts/key";
import type { EntityKey } from "@louver/contracts/key";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as UiSchema from "effect/ui/UiSchema";

import { ListSearchSchema } from "../domain/list-search.ts";
import { AppRoute, WorkspaceRoute } from "../routes.ts";

const Message = UiSchema.TaggedEnum({ ChangedRoute: {} });

const LastListSchema = Schema.Option(
  Schema.Struct({
    projectKey: EntityKeySchema,
    search: Schema.toType(ListSearchSchema),
  })
);

const listAt = (route: typeof WorkspaceRoute.Type) =>
  AppRoute.guards.Flags(route)
    ? Option.some({
        projectKey: route.params.projectKey,
        search: route.search,
      })
    : Option.none();

/** Remembers the flag list as a person saw it last, with its search and filters. */
export const LastList = Component.define({
  message: Message,
  model: LastListSchema,
  name: "LastList",
  props: Schema.Struct({ route: WorkspaceRoute }),
  restore: false,
  shares: { value: ({ model }) => model },
}).make({
  init: ({ props }) => listAt(props.route),
  onPropsChange: (props, previous) =>
    props.route === previous.route ? undefined : Message.ChangedRoute(),
  update: {
    ChangedRoute: (state) =>
      Option.orElse(listAt(state.props.route), () => state.model),
  },
});

/** The address that leads from a flag back to the list as it was, in the environment `env`. */
export const listHref = (
  last: typeof LastListSchema.Type,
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
