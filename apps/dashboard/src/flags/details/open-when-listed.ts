import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { liveItems } from "../../api/known-items.ts";
import { AppRoute, flagRoute } from "../../routes.ts";
import { WatchFlags } from "../queries/watch-flags.ts";

const Message = UiSchema.TaggedEnum({ ArrivedFlags: {} });

/**
 * Opens the page of a flag as soon as the live list of the project has it. Render it after the
 * server created the flag: before that the page would say that the flag does not exist.
 */
export const OpenWhenListed = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "OpenWhenListed",
  props: Schema.Struct({
    flagKey: EntityKeySchema,
    projectId: ProjectIdSchema,
    route: AppRoute.subset(["Flags"]),
  }),
  queries: {
    flags: {
      args: ({ props }) => ({ projectId: props.projectId }),
      onChange: () => Message.ArrivedFlags(),
      query: WatchFlags,
      restore: false,
    },
  },
}).make({
  init: () => ({}),
  update: {
    ArrivedFlags: (state) => {
      const { flagKey, route } = state.props;

      const isListed = Option.exists(
        state.queries.flags.pipe(liveItems, AsyncResult.value),
        Arr.some(({ key }) => key === flagKey)
      );

      return isListed
        ? state.run(
            Router.push(
              AppRoute,
              flagRoute({
                flagKey,
                projectKey: route.params.projectKey,
                search: route.search,
              })
            ).pipe(Command.asNoop)
          )
        : state.model;
    },
  },
  view: (html) => html.span.class("hidden"),
});
