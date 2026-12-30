import { ProjectIdSchema } from "@louver/contracts/id";
import type { ProjectId } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import type { EntityKey } from "@louver/contracts/key";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

import { liveItems } from "../../api/known-items.ts";
import { AppRoute, flagRoute } from "../../routes.ts";
import { WatchFlags } from "../queries/watch-flags.ts";

const Message = UiSchema.TaggedEnum({ ListedFlag: {} });

const untilListed = (projectId: ProjectId, flagKey: EntityKey) =>
  WatchFlags.peek({ projectId }).pipe(
    Effect.map((held) =>
      AsyncResult.isSuccess(held)
        ? WatchFlags.changes({ projectId }).pipe(
            Stream.filter((result) =>
              Option.exists(
                result.pipe(liveItems, AsyncResult.value),
                Arr.some(({ key }) => key === flagKey)
              )
            )
          )
        : Stream.succeed(held)
    ),
    Stream.unwrap,
    Stream.take(1),
    Stream.map(() => Message.ListedFlag())
  );

/**
 * Opens the page of a flag that the server has created. If the tab still has the live list of all
 * flags from another page, it waits until the flag is on it: before that the page would say that the
 * flag does not exist.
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
}).make({
  init: () => ({}),
  subscriptions: ({ props: { flagKey, projectId } }) => [
    Subscription.make("Listed", `${projectId}/${flagKey}`, () =>
      untilListed(projectId, flagKey)
    ),
  ],
  update: {
    ListedFlag: (state) => {
      const { flagKey, route } = state.props;

      return state.run(
        Router.push(
          AppRoute,
          flagRoute({
            flagKey,
            projectKey: route.params.projectKey,
            search: route.search,
          })
        ).pipe(Command.asNoop)
      );
    },
  },
  view: (html) => html.span.class("hidden"),
});
