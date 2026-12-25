import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as Query from "effect/ui/Query";
import * as UiSchema from "effect/ui/UiSchema";

import { ConnectionNotice } from "../../components/connection-notice.ts";
import { Page } from "../../components/page.ts";
import { Unavailable } from "../../components/unavailable.ts";
import { CreateFlag } from "../../flags/components/create-flag.ts";
import { WatchFlags } from "../../flags/queries/watch-flags.ts";
import { Texts } from "../../i18n.ts";
import { ListProjects } from "../../projects/queries/list-projects.ts";
import { AppRoute } from "../../routes.ts";
import { GetCurrentUser } from "../../session/queries/get-current-user.ts";

const Message = UiSchema.TaggedEnum({ LostAccess: {}, PressedRetry: {} });

const CheckAccess = Command.make("CheckAccess", {}, () =>
  Query.invalidate(GetCurrentUser, ListProjects).pipe(Effect.as(Component.noop))
);

const Retry = Command.make("RetryFlags", {}, () =>
  Query.invalidate(WatchFlags).pipe(Effect.as(Component.noop))
);

/** All flags of a project. */
export const FlagsPage = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "FlagsPage",
  props: Schema.Struct({ project: ProjectSchema, user: UserSchema }),
  queries: {
    flags: {
      args: ({ props }) => ({ projectId: props.project.id }),
      onChange: (flags) =>
        AsyncResult.error(flags).pipe(
          Option.filter(({ _tag }) => _tag !== "UiRpcError"),
          Option.map(() => Message.LostAccess()),
          Option.getOrUndefined
        ),
      query: WatchFlags,
    },
  },
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(reads.i18n.text("flags.title"))],
  init: () => ({}),
  update: {
    LostAccess: (state) => state.run(CheckAccess.make()),
    PressedRetry: (state) => state.run(Retry.make()),
  },
  view: (html) => {
    const { project, user } = html.props;
    const { flags } = html.queries;
    const { i18n } = html.reads;
    const known = AsyncResult.value(flags);

    if (AsyncResult.isFailure(flags) && Option.isNone(known)) {
      return html.div
        .class("mx-auto max-w-120 px-6 py-[18vh]")
        .children(Unavailable(html, { i18n, onRetry: Message.PressedRetry() }));
    }

    return Page(html, {
      children: [
        html.div.class("mb-5 flex justify-end").children(
          CreateFlag(html, {
            props: { projectId: project.id, userId: user.id },
          })
        ),
        html.ul.children(
          Arr.map(Option.getOrElse(known, Arr.empty), ({ id, key, name }) =>
            html.li.key(id).children(
              html.a
                .attr(
                  "href",
                  AppRoute.Flag.href({
                    params: { flagKey: key, projectKey: project.key },
                  })
                )
                .children(name)
            )
          )
        ),
        ConnectionNotice(html, {
          i18n,
          isLost: Option.isSome(known) && flags.waiting,
        }),
      ],
      title: i18n.text("flags.title"),
    });
  },
});
