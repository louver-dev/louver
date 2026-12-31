import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { SdkKeySchema } from "@louver/contracts/sdk/key";
import * as Arr from "effect/Array";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { AddButton } from "#dashboard/components/form/add-button.ts";
import {
  ListSection,
  focusAfter,
  focusAfterClose,
} from "#dashboard/components/list-section.ts";
import {
  ChangeNews,
  changeNews,
  opening,
  whenBack,
  whenRightsGo,
} from "#dashboard/projects/changes/change-news.ts";
import {
  ChangeProblemSchema,
  ReloadSettings,
} from "#dashboard/projects/changes/change-problem.ts";
import {
  Change,
  ChangeQuestion,
} from "#dashboard/projects/changes/change-question.ts";
import { ListSdkKeys } from "#dashboard/projects/queries/project/list-sdk-keys.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { CreateSdkKey } from "./create-sdk-key.ts";
import { SdkKeyTable } from "./sdk-key-table.ts";

const Message = UiSchema.TaggedEnum({
  CreatedSdkKey: {},
  DeletedSdkKey: { isAsking: Schema.Boolean, name: Schema.String },
  FinishedCreation: {},
  LostRights: {},
  PressedCreate: {},
  PressedDelete: { sdkKey: SdkKeySchema },
  PressedRetry: {},
  RefusedDeletion: { name: Schema.String, problem: ChangeProblemSchema },
  RefusedSdkKey: { name: Schema.String, problem: ChangeProblemSchema },
  RequestedCloseDialog: {},
});

const Title = Html.ref("SdkKeysTitle", "h2");

const afterQuestion = ({ hasNewKey }: { readonly hasNewKey: boolean }) =>
  hasNewKey ? "create" : "none";

const SdkKeysPartNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    asked: Schema.Option(SdkKeySchema),
    dialog: Schema.Literals(["create", "delete", "none"]),
    hasNewKey: Schema.Boolean,
    news: Schema.Option(ChangeNews),
  }),
  name: "SdkKeysPart",
  props: Schema.Struct({
    canManage: Schema.Boolean,
    environment: EnvironmentSchema,
  }),
  queries: {
    sdkKeys: {
      args: ({ props: { environment } }) => ({
        environmentId: environment.id,
        projectId: environment.projectId,
      }),
      query: ListSdkKeys,
    },
  },
  reads: { i18n: Texts },
  restore: (model) => ({ ...whenBack(model), hasNewKey: false }),
}).make({
  init: () => ({
    asked: Option.none(),
    dialog: "none",
    hasNewKey: false,
    news: Option.none(),
  }),
  onPropsChange: whenRightsGo(() => Message.LostRights()),
  update: {
    CreatedSdkKey: (state) =>
      state.evolve({
        dialog: (dialog) => (dialog === "none" ? "create" : dialog),
        hasNewKey: true,
      }),
    DeletedSdkKey: (state, { isAsking, name }) => {
      const dialog = isAsking ? afterQuestion(state.model) : state.model.dialog;

      return state
        .evolve({
          dialog: () => dialog,
          news: Option.some(ChangeNews.Deleted({ name })),
        })
        .run(...focusAfter(Title, dialog));
    },
    FinishedCreation: (state) =>
      state
        .evolve({ dialog: "none", hasNewKey: false })
        .run(...focusAfter(Title, "none")),
    LostRights: (state) => state.run(...focusAfter(Title, state.model.dialog)),
    PressedCreate: (state) => state.evolve(opening("create")),
    PressedDelete: (state, { sdkKey }) =>
      state.evolve({
        ...opening("delete"),
        asked: Option.some(sdkKey),
      }),
    PressedRetry: (state) => state.run(ReloadSettings.make()),
    RefusedDeletion: (state, refused) =>
      state.evolve({ news: Option.some(ChangeNews.Unchanged(refused)) }),
    RefusedSdkKey: (state, refused) =>
      state.evolve({ news: Option.some(ChangeNews.NotCreated(refused)) }),
    RequestedCloseDialog: (state) => {
      const dialog = afterQuestion(state.model);

      return state
        .evolve({ dialog })
        .run(...focusAfterClose(Title, dialog, state.props));
    },
  },
  view: (html, { asked, dialog, news }) => {
    const { canManage, environment } = html.props;
    const { sdkKeys } = html.queries;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);

    const hasSome = sdkKeys.pipe(
      AsyncResult.value,
      Option.exists(Arr.isReadonlyArrayNonEmpty)
    );

    const create = (variant: "framed" | "primary") =>
      AddButton(html, {
        label: texts.text("sdkKeys.create"),
        onPress: Message.PressedCreate(),
        variant,
      });

    return html.div.children(
      ListSection(html, {
        i18n,
        action: canManage && hasSome ? [create("framed")] : undefined,
        empty: texts.text("sdkKeys.none", { name: environment.name }),
        emptyAction: canManage ? [create("primary")] : undefined,
        id: "sdk-keys",
        lead: texts.text("sdkKeys.lead"),
        list: ({ items }) =>
          SdkKeyTable(html, {
            i18n,
            items,
            labelledBy: "sdk-keys",
            onDelete: canManage
              ? (sdkKey) => Message.PressedDelete({ sdkKey })
              : undefined,
          }),
        news: changeNews(i18n, news),
        onRetry: Message.PressedRetry(),
        result: sdkKeys,
        title: texts.text("sdkKeys.title"),
        titleRef: Title,
      }),
      CreateSdkKey(html, {
        onEmit: {
          CreatedSdkKey: () => Message.CreatedSdkKey(),
          FinishedCreation: () => Message.FinishedCreation(),
          RefusedSdkKey: (refused) => Message.RefusedSdkKey(refused),
          RequestedClose: () => Message.RequestedCloseDialog(),
        },
        props: { environment, isOpen: dialog === "create" },
      }),
      Option.match(asked, {
        onNone: () => false,
        onSome: (sdkKey) =>
          ChangeQuestion(html, {
            onEmit: {
              MadeChange: ({ change, isAsking }) =>
                Message.DeletedSdkKey({ isAsking, name: change.name }),
              RefusedChange: (refused) => Message.RefusedDeletion(refused),
              RequestedClose: () => Message.RequestedCloseDialog(),
            },
            props: {
              change: Change.DeleteSdkKey({
                name: sdkKey.name,
                ref: {
                  environmentId: environment.id,
                  projectId: environment.projectId,
                  sdkKeyId: sdkKey.id,
                },
              }),
              confirm: texts.text("delete"),
              isOpen: dialog === "delete",
              text: texts.text("sdkKeys.deleteText"),
              title: texts.text("sdkKeys.deleteTitle", { name: sdkKey.name }),
            },
          }),
      })
    );
  },
});

/** The SDK keys of one environment. Give it the id of the environment as its `key`. */
export const SdkKeysPart = SdkKeysPartNoDeps.pipe(
  Component.provide(ListSdkKeys.layer.pipe(Layer.provide(LouverClient.layer)))
);
