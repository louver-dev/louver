import { EnvironmentIdSchema } from "@louver/contracts/id";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ProjectSchema } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";

import { AddButton } from "#dashboard/components/form/add-button.ts";
import {
  ListSection,
  focusAfter,
  focusAfterClose,
} from "#dashboard/components/list-section.ts";
import {
  afterBack,
  oneOpen,
} from "#dashboard/components/page-state/open-menus.ts";
import {
  ChangeNews,
  changeNews,
  opening,
  whenBack,
} from "#dashboard/projects/changes/change-news.ts";
import {
  ChangeProblemSchema,
  ReloadSettings,
  answer,
} from "#dashboard/projects/changes/change-problem.ts";
import { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { CreateEnvironment } from "./create-environment.ts";
import { EnvironmentDialogs } from "./environment-dialogs.ts";
import { EnvironmentTable } from "./environment-table.ts";
import { NextStep, NextStepText } from "./next-step.ts";
import { RunSetAdminsOnly } from "./run-set-admins-only.ts";

const DialogSchema = Schema.Literals(["create", "delete", "none", "rename"]);

const Message = UiSchema.TaggedEnum({
  ArrivedEnvironments: { ids: Schema.Array(EnvironmentIdSchema) },
  CreatedEnvironment: {
    environment: EnvironmentSchema,
    isAsking: Schema.Boolean,
  },
  DeletedEnvironment: {
    id: EnvironmentIdSchema,
    isAsking: Schema.Boolean,
    name: Schema.String,
  },
  LostMenu: {},
  PickedAction: {
    action: Schema.Literals(["delete", "rename"]),
    environment: EnvironmentSchema,
  },
  PressedCreate: {},
  PressedRetry: {},
  RefusedChange: { name: Schema.String, problem: ChangeProblemSchema },
  RefusedEnvironment: { name: Schema.String, problem: ChangeProblemSchema },
  RequestedCloseDialog: {},
  SwitchedAdminsOnly: { environment: EnvironmentSchema, isOn: Schema.Boolean },
  ToggledMenu: { environmentId: EnvironmentIdSchema, isOpen: Schema.Boolean },
});

const Title = Html.ref("EnvironmentsTitle", "h2");

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({
    created: Schema.Option(EnvironmentSchema),
    dialog: DialogSchema,
    news: Schema.Option(ChangeNews),
    openMenu: Schema.Option(EnvironmentIdSchema),
    subject: Schema.Option(EnvironmentSchema),
  }),
  name: "EnvironmentsPart",
  props: Schema.Struct({ canManage: Schema.Boolean, project: ProjectSchema }),
  queries: {
    environments: {
      args: ({ props }) => ({ projectId: props.project.id }),
      onChange: (result) =>
        AsyncResult.isSuccess(result) && !result.waiting
          ? Message.ArrivedEnvironments({
              ids: Arr.map(result.value, ({ id }) => id),
            })
          : undefined,
      query: ListEnvironments,
    },
  },
  reads: { i18n: Texts },
  restore: (model) => ({ ...whenBack(model), openMenu: Option.none() }),
});

const EnvironmentsPartNoDeps = Definition.make({
  init: () => ({
    created: Option.none(),
    dialog: "none",
    news: Option.none(),
    openMenu: Option.none(),
    subject: Option.none(),
  }),
  onPropsChange: ({ canManage }, previous) =>
    canManage === previous.canManage ? undefined : Message.LostMenu(),
  subscriptions: () => [afterBack(Message.LostMenu())],
  update: {
    ArrivedEnvironments: (state, { ids }) =>
      state.evolve({
        created: Option.filter(({ id }) => Arr.contains(ids, id)),
      }),
    CreatedEnvironment: (state, { environment, isAsking }) => {
      const next = state.evolve({ created: Option.some(environment) });

      return isAsking
        ? next
            .evolve({ dialog: "none" })
            .run(HtmlCommand.focus(NextStepText, () => Component.noop))
        : next;
    },
    DeletedEnvironment: (state, { id, isAsking, name }) => {
      const next = state.evolve({
        created: Option.filter((created) => created.id !== id),
        dialog: (dialog) => (isAsking ? "none" : dialog),
        news: Option.some(ChangeNews.Deleted({ name })),
      });

      return isAsking ? next.run(...focusAfter(Title, "none")) : next;
    },
    LostMenu: (state) => state.evolve({ openMenu: Option.none() }),
    PickedAction: (state, { action, environment }) =>
      state.evolve({
        ...opening(action),
        openMenu: Option.none(),
        subject: Option.some(environment),
      }),
    PressedCreate: (state) => state.evolve(opening("create")),
    PressedRetry: (state) => state.run(ReloadSettings.make()),
    RefusedChange: (state, about) =>
      state.evolve({ news: Option.some(ChangeNews.Unchanged(about)) }),
    RefusedEnvironment: (state, about) =>
      state.evolve({ news: Option.some(ChangeNews.NotCreated(about)) }),
    RequestedCloseDialog: (state) =>
      state
        .evolve({ dialog: "none" })
        .run(...focusAfterClose(Title, "none", state.props)),
    SwitchedAdminsOnly: (state, { environment, isOn }) => {
      const { id: environmentId, name, projectId } = environment;

      return state.evolve({ news: Option.none() }).run(
        RunSetAdminsOnly.make({
          adminsOnly: isOn,
          environmentId,
          projectId,
        }).pipe(
          answer({
            onProblem: (problem) => Message.RefusedChange({ name, problem }),
            onSuccess: () => Component.noop,
          })
        )
      );
    },
    ToggledMenu: (state, { environmentId, isOpen }) =>
      state.evolve({ openMenu: oneOpen(environmentId, isOpen) }),
  },
  view: (html, { created, dialog, news, openMenu, subject }) => {
    const { canManage, project } = html.props;
    const { environments } = html.queries;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);

    const known = AsyncResult.value(environments);
    const hasSome = Option.exists(known, Arr.isReadonlyArrayNonEmpty);

    const ready = Option.map(created, (environment) =>
      known.pipe(
        Option.flatMap(Arr.findFirst(({ id }) => id === environment.id)),
        Option.getOrElse(() => environment)
      )
    );

    const create = (variant: "framed" | "primary") =>
      AddButton(html, {
        label: texts.text("environments.create"),
        onPress: Message.PressedCreate(),
        variant,
      });

    return html.div.children(
      ListSection(html, {
        i18n,
        action: canManage && hasSome ? [create("framed")] : undefined,
        empty: texts.text("environments.none"),
        emptyAction: canManage ? [create("primary")] : undefined,
        id: "environments",
        list: ({ items }) =>
          EnvironmentTable(html, {
            i18n,
            items,
            controls: canManage
              ? {
                  isBusy: ({ id }) =>
                    html.isRunning(RunSetAdminsOnly, { environmentId: id }),
                  onPick: (environment, action) =>
                    Message.PickedAction({ action, environment }),
                  onSwitch: (environment, isOn) =>
                    Message.SwitchedAdminsOnly({ environment, isOn }),
                  onToggleMenu: ({ id }, isOpen) =>
                    Message.ToggledMenu({ environmentId: id, isOpen }),
                  openMenu,
                }
              : undefined,
            labelledBy: "environments",
          }),
        news: changeNews(i18n, news),
        onRetry: Message.PressedRetry(),
        result: environments,
        title: texts.text("environments.title"),
        titleRef: Title,
      }),
      Option.match(ready, {
        onNone: () => false,
        onSome: (environment) => NextStep(html, { environment, i18n, project }),
      }),
      CreateEnvironment(html, {
        onEmit: {
          CreatedEnvironment: (done) => Message.CreatedEnvironment(done),
          RefusedEnvironment: (refused) => Message.RefusedEnvironment(refused),
          RequestedClose: () => Message.RequestedCloseDialog(),
        },
        props: { isOpen: dialog === "create", projectId: project.id },
      }),
      Option.match(subject, {
        onNone: () => false,
        onSome: (environment) =>
          EnvironmentDialogs(html, {
            environment,
            i18n,
            onClose: Message.RequestedCloseDialog(),
            onDeleted: (about) => Message.DeletedEnvironment(about),
            onRefused: (about) => Message.RefusedChange(about),
            open: dialog,
          }),
      })
    );
  },
});

/** The environments of a project, with everything that people who may change them can do. */
export const EnvironmentsPart = EnvironmentsPartNoDeps.pipe(
  Component.provide(changeLayer(RunSetAdminsOnly))
);
