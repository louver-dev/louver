import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { loadStatus } from "#dashboard/components/page-state/load.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { canEdit } from "#dashboard/projects/can-edit.ts";
import { canManage } from "#dashboard/projects/can-manage.ts";
import { ReloadSettings } from "#dashboard/projects/changes/change-problem.ts";
import { GetOwnRole } from "#dashboard/projects/queries/project/get-own-role.ts";
import { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { SettingsContent } from "./settings-content.ts";

const Message = UiSchema.TaggedEnum({ PressedRetry: {} });

/** The settings of a project: its environments, SDK keys, attributes, members, and the project itself. The address says which part shows. The page asks for the version of the project only to hear when somebody deletes the project. */
export const SettingsPage = Html.component({
  message: Message,
  model: Schema.Struct({ attempt: Schema.Natural }),
  name: "SettingsPage",
  props: Schema.Struct({
    project: ProjectSchema,
    route: AppRoute.subset(["Settings"]),
    user: UserSchema,
  }),
  queries: {
    environments: {
      args: ({ props }) => ({ projectId: props.project.id }),
      query: ListEnvironments,
    },
    role: {
      args: ({ props }) => ({ projectId: props.project.id }),
      query: GetOwnRole,
    },
    version: {
      args: ({ props }) => ({ projectId: props.project.id }),
      query: WatchVersion,
      restore: false,
    },
  },
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(settingsTexts(reads.i18n).text("title"))],
  init: () => ({ attempt: 0 }),
  update: {
    PressedRetry: (state) =>
      state.evolve({ attempt: Num.increment }).run(ReloadSettings.make()),
  },
  view: (html, { attempt }) => {
    const { project, route, user } = html.props;
    const { environments, role } = html.queries;

    const status = user.owner
      ? loadStatus(environments)
      : loadStatus(environments, role);

    const page = AsyncResult.value(environments).pipe(
      Option.filter(() => status === "ready"),
      Option.map((known) =>
        SettingsContent(html, {
          attempt,
          project,
          route,
          user,
          canEdit: canEdit(user, role),
          canManage: canManage(user, role),
          environments: known,
          i18n: html.reads.i18n,
          onRetry: Message.PressedRetry(),
        })
      ),
      Option.getOrUndefined
    );

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: { status, size: "page" },
      slots: { page },
    });
  },
});
