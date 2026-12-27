import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { loadStatus } from "../../components/page-state/load.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { Drafts, DraftsMessage } from "../../flag-config/drafts/drafts.ts";
import { canManage } from "../../projects/can-manage.ts";
import { ReloadSettings } from "../../projects/changes/change-problem.ts";
import { CheckAccess, whenRefused } from "../../projects/check-access.ts";
import { ListEnvironments } from "../../projects/queries/list-environments.ts";
import { ListMembers } from "../../projects/queries/list-members.ts";
import { AppRoute } from "../../routes.ts";
import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import { SettingsContent } from "./settings-content.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedEnvironments: {},
  LeftProject: {},
  LostAccess: {},
  PressedRetry: {},
});

const refused = whenRefused(() => Message.LostAccess());

/** The settings of a project: its environments, SDK keys, members, and the project itself. The address says which part shows. */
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
      onChange: (result) => refused(result) ?? Message.ArrivedEnvironments(),
      query: ListEnvironments,
    },
    members: {
      args: ({ props }) => ({ projectId: props.project.id }),
      onChange: refused,
      query: ListMembers,
    },
  },
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(settingsTexts(reads.i18n).text("title"))],
  init: () => ({ attempt: 0 }),
  update: {
    ArrivedEnvironments: (state) =>
      AsyncResult.value(state.queries.environments).pipe(
        Option.match({
          onNone: () => state,
          onSome: (environments) =>
            state.send(
              Drafts,
              DraftsMessage.ArrivedEnvironments({
                environmentIds: Arr.map(environments, ({ id }) => id),
                projectId: state.props.project.id,
              })
            ),
        })
      ),
    LeftProject: (state) =>
      state.send(
        Drafts,
        DraftsMessage.LostSubject({ id: state.props.project.id })
      ),
    LostAccess: (state) => state.run(CheckAccess.make()),
    PressedRetry: (state) =>
      state.evolve({ attempt: Num.increment }).run(ReloadSettings.make()),
  },
  view: (html, { attempt }) => {
    const { project, route, user } = html.props;
    const { environments, members } = html.queries;

    const page = Option.all({
      environments: AsyncResult.value(environments),
      members: AsyncResult.value(members),
    }).pipe(
      Option.map((known) =>
        SettingsContent(html, {
          attempt,
          project,
          route,
          user,
          canManage: canManage(user, members),
          environments: known.environments,
          i18n: html.reads.i18n,
          onLeft: Message.LeftProject(),
          onRetry: Message.PressedRetry(),
        })
      ),
      Option.getOrUndefined
    );

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: { size: "page", status: loadStatus(environments, members) },
      slots: { page },
    });
  },
});
