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
import {
  listedName,
  newsAfterList,
  newsAfterSave,
  withSavedNames,
} from "./environment-names.ts";
import { EnvironmentTable } from "./environment-table.ts";
import { NextStep, NextStepText } from "./next-step.ts";
import { RunSetAdminsOnly } from "./run-set-admins-only.ts";

const DialogSchema = Schema.Literals(["create", "delete", "none", "rename"]);

const Message = UiSchema.TaggedEnum({
  ArrivedEnvironments: {
    environments: Schema.Array(EnvironmentSchema),
    loadedAt: Schema.Finite,
  },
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
  RefusedName: {
    id: EnvironmentIdSchema,
    name: Schema.String,
    problem: ChangeProblemSchema,
  },
  RefusedEnvironment: { name: Schema.String, problem: ChangeProblemSchema },
  RequestedCloseDialog: {},
  SavedName: { id: EnvironmentIdSchema, name: EnvironmentSchema.fields.name },
  SwitchedAdminsOnly: { environment: EnvironmentSchema, isOn: Schema.Boolean },
  ToggledMenu: { environmentId: EnvironmentIdSchema, isOpen: Schema.Boolean },
});

const Title = Html.ref("EnvironmentsTitle", "h2");

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({
    created: Schema.Option(EnvironmentSchema),
    dialog: DialogSchema,
    loadedAt: Schema.Finite,
    news: Schema.Option(ChangeNews),
    openMenu: Schema.Option(EnvironmentIdSchema),
    savedNames: Schema.Record(Schema.String, EnvironmentSchema.fields.name),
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
              environments: result.value,
              loadedAt: result.timestamp,
            })
          : undefined,
      query: ListEnvironments,
    },
  },
  reads: { i18n: Texts },
  restore: (model) => ({
    ...whenBack(model),
    openMenu: Option.none(),
  }),
});

const EnvironmentsPartNoDeps = Definition.make({
  init: () => ({
    created: Option.none(),
    dialog: "none",
    loadedAt: 0,
    news: Option.none(),
    openMenu: Option.none(),
    savedNames: {},
    subject: Option.none(),
  }),
  onPropsChange: ({ canManage }, previous) =>
    canManage === previous.canManage ? undefined : Message.LostMenu(),
  subscriptions: () => [afterBack(Message.LostMenu())],
  update: {
    ArrivedEnvironments: (state, { environments, loadedAt }) =>
      loadedAt === state.model.loadedAt
        ? state.model
        : state.evolve({
            loadedAt,
            created: Option.filter((created) =>
              Arr.some(environments, ({ id }) => id === created.id)
            ),
            news: (news) => newsAfterList(news, environments),
            savedNames: {},
          }),
    CreatedEnvironment: (state, { environment, isAsking }) => {
      const next = state.evolve({ created: Option.some(environment) });

      return isAsking
        ? next
            .evolve({ dialog: "none" })
            .run(HtmlCommand.focus(NextStepText, () => Component.noop))
        : next;
    },
    DeletedEnvironment: (state, { id, isAsking, name: oldName }) => {
      const name = state.queries.environments.pipe(
        AsyncResult.value,
        Option.getOrElse(() => []),
        (known) => withSavedNames(known, state.model.savedNames),
        (known) => listedName(known, { id, name: oldName })
      );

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
    RefusedName: (state, about) =>
      state.evolve({
        news: Option.some(
          ChangeNews.NameRefused({ ...about, isListed: false })
        ),
      }),
    RequestedCloseDialog: (state) =>
      state
        .evolve({ dialog: "none" })
        .run(...focusAfterClose(Title, "none", state.props)),
    SavedName: (state, { id, name }) =>
      state.evolve({
        news: (news) => newsAfterSave(news, id),
        savedNames: (saved) => ({ ...saved, [id]: name }),
      }),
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
  view: (html, { created, dialog, news, openMenu, savedNames, subject }) => {
    const { canManage, project } = html.props;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);

    const environments = AsyncResult.map(html.queries.environments, (listed) =>
      withSavedNames(listed, savedNames)
    );

    const known = AsyncResult.value(environments);

    const asListed = (environment: typeof EnvironmentSchema.Type) =>
      known.pipe(
        Option.flatMap(Arr.findFirst(({ id }) => id === environment.id)),
        Option.getOrElse(() => environment)
      );

    return html.div.children(
      ListSection(html, {
        i18n,
        add: canManage
          ? {
              label: texts.text("environments.create"),
              onPress: Message.PressedCreate(),
            }
          : undefined,
        empty: texts.text("environments.none"),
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
      Option.match(created, {
        onNone: () => false,
        onSome: (environment) =>
          NextStep(html, {
            i18n,
            project,
            environment: asListed(environment),
          }),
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
            i18n,
            environment: asListed(environment),
            onClose: Message.RequestedCloseDialog(),
            onDeleted: (about) => Message.DeletedEnvironment(about),
            onRefused: (about) => Message.RefusedChange(about),
            onRefusedName: (about) => Message.RefusedName(about),
            onSavedName: (about) => Message.SavedName(about),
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
