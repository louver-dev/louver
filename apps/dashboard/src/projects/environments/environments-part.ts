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

import { AddButton } from "../../components/form/add-button.ts";
import { ListSection } from "../../components/list-section.ts";
import { oneOpen } from "../../components/page-state/one-open.ts";
import { changeLayer } from "../../session/change-layer.ts";
import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import {
  ChangeProblemSchema,
  ReloadSettings,
  answer,
  reloadSettings,
  whyUnchanged,
} from "../changes/change-problem.ts";
import { Change, ChangeQuestion } from "../changes/change-question.ts";
import { ListEnvironments } from "../queries/list-environments.ts";
import { CreateEnvironment } from "./create-environment.ts";
import { EnvironmentTable } from "./environment-table.ts";
import { NextStep, NextStepText } from "./next-step.ts";
import { RenameEnvironment } from "./rename-environment.ts";
import { RunSetAdminsOnly } from "./run-set-admins-only.ts";

const DialogSchema = Schema.Literals(["create", "delete", "none", "rename"]);

const News = UiSchema.TaggedEnum({
  Deleted: { name: Schema.String },
  Unchanged: { name: Schema.String, problem: ChangeProblemSchema },
});

const Message = UiSchema.TaggedEnum({
  Closed: {},
  Created: { environment: EnvironmentSchema },
  Deleted: { environment: EnvironmentSchema },
  Picked: {
    action: Schema.Literals(["delete", "rename"]),
    environment: EnvironmentSchema,
  },
  PressedCreate: {},
  PressedRetry: {},
  Refused: { name: Schema.String, problem: ChangeProblemSchema },
  Switched: { environment: EnvironmentSchema, isOn: Schema.Boolean },
  ToggledMenu: { environmentId: EnvironmentIdSchema, isOpen: Schema.Boolean },
});

const Title = Html.ref("EnvironmentsTitle", "h2");

const Events = UiSchema.TaggedEnum({ Deleted: { id: EnvironmentIdSchema } });

const Definition = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    created: Schema.Option(EnvironmentSchema),
    dialog: DialogSchema,
    news: Schema.Option(News),
    openMenu: Schema.Option(EnvironmentIdSchema),
    subject: Schema.Option(EnvironmentSchema),
  }),
  name: "EnvironmentsPart",
  props: Schema.Struct({ canManage: Schema.Boolean, project: ProjectSchema }),
  queries: {
    environments: {
      args: ({ props }) => ({ projectId: props.project.id }),
      query: ListEnvironments,
    },
  },
  reads: { i18n: Texts },
});

const EnvironmentsPartNoDeps = Definition.make({
  init: () => ({
    created: Option.none(),
    dialog: "none",
    news: Option.none(),
    openMenu: Option.none(),
    subject: Option.none(),
  }),
  update: {
    Closed: (state) => state.evolve({ dialog: "none" }),
    Created: (state, { environment }) => {
      const next = state.evolve({ created: Option.some(environment) });

      return state.model.dialog === "create"
        ? next
            .evolve({ dialog: "none" })
            .run(HtmlCommand.focus(NextStepText, () => Component.noop))
        : next;
    },
    Deleted: (state, { environment: { id, name } }) =>
      state
        .evolve({
          created: Option.filter((created) => created.id !== id),
          dialog: "none",
          news: Option.some(News.Deleted({ name })),
        })
        .emit(Events.Deleted({ id }))
        .run(ReloadSettings.make())
        .run(HtmlCommand.focus(Title, () => Component.noop)),
    Picked: (state, { action, environment }) =>
      state.evolve({
        dialog: action,
        news: Option.none(),
        openMenu: Option.none(),
        subject: Option.some(environment),
      }),
    PressedCreate: (state) =>
      state.evolve({ dialog: "create", news: Option.none() }),
    PressedRetry: (state) => state.run(ReloadSettings.make()),
    Refused: (state, { name, problem }) =>
      state.evolve({ news: Option.some(News.Unchanged({ name, problem })) }),
    Switched: (state, { environment, isOn }) => {
      const { id: environmentId, name, projectId } = environment;

      return state.evolve({ news: Option.none() }).run(
        RunSetAdminsOnly.make({
          adminsOnly: isOn,
          environmentId,
          projectId,
        }).pipe(
          answer({
            onProblem: (problem) => Message.Refused({ name, problem }),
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

    const hasSome = environments.pipe(
      AsyncResult.value,
      Option.exists(Arr.isReadonlyArrayNonEmpty)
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
                    Message.Picked({ action, environment }),
                  onSwitch: (environment, isOn) =>
                    Message.Switched({ environment, isOn }),
                  onToggleMenu: ({ id }, isOpen) =>
                    Message.ToggledMenu({ environmentId: id, isOpen }),
                  openMenu,
                }
              : undefined,
            labelledBy: "environments",
          }),
        news: news.pipe(
          Option.map(
            News.match({
              Deleted: (about) => texts.text("deleted", about),
              Unchanged: ({ name, problem }) =>
                texts.text("unchanged", {
                  name,
                  problem: whyUnchanged(i18n, problem),
                }),
            })
          ),
          Option.getOrUndefined
        ),
        onRetry: Message.PressedRetry(),
        result: environments,
        title: texts.text("environments.title"),
        titleRef: Title,
      }),
      Option.match(created, {
        onNone: () => false,
        onSome: (environment) => NextStep(html, { environment, i18n, project }),
      }),
      CreateEnvironment(html, {
        onEmit: {
          Closed: () => Message.Closed(),
          Created: ({ environment }) => Message.Created({ environment }),
        },
        props: { isOpen: dialog === "create", projectId: project.id },
      }),
      Option.match(subject, {
        onNone: () => false,
        onSome: (environment) =>
          html.div.key(environment.id).children(
            RenameEnvironment(html, {
              onEmit: { Closed: () => Message.Closed() },
              props: { environment, isOpen: dialog === "rename" },
            }),
            ChangeQuestion(html, {
              onEmit: {
                Closed: () => Message.Closed(),
                Done: () => Message.Deleted({ environment }),
              },
              props: {
                change: Change.DeleteEnvironment({
                  environmentId: environment.id,
                  projectId: environment.projectId,
                }),
                confirm: texts.text("environments.confirmDelete"),
                isOpen: dialog === "delete",
                needsKey: {
                  label: texts.text("environments.deleteKey", {
                    key: environment.key,
                  }),
                  wanted: environment.key,
                  wrong: texts.text("environments.keyWrong"),
                },
                text: texts.text("environments.deleteLead"),
                title: texts.text("environments.deleteTitle", {
                  name: environment.name,
                }),
              },
            })
          ),
      })
    );
  },
});

/** The environments of a project, with everything that people who may change them can do. `Deleted` says which one is gone, so that its drafts can go too. */
export const EnvironmentsPart = EnvironmentsPartNoDeps.pipe(
  Component.provide(changeLayer(RunSetAdminsOnly, reloadSettings))
);
