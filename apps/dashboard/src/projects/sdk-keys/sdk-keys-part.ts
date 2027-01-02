import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { SdkKeySchema } from "@louver/contracts/sdk/key";
import * as Arr from "effect/Array";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { AddButton } from "#dashboard/components/form/add-button.ts";
import {
  SectionNote,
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
import { ChangeProblemSchema } from "#dashboard/projects/changes/change-problem.ts";
import {
  Change,
  ChangeQuestion,
} from "#dashboard/projects/changes/change-question.ts";
import { PagedSection } from "#dashboard/projects/components/paged-section.ts";
import {
  afterAnswer,
  newestSchema,
} from "#dashboard/projects/queries/paged/newest.ts";
import { ListSdkKeys } from "#dashboard/projects/queries/project/list-sdk-keys.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { CreateSdkKey } from "./create-sdk-key.ts";
import { pagedSdkKeys } from "./paged-sdk-keys.ts";
import { SdkKeyList } from "./sdk-key-list.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedKeys: {},
  ChangedSearch: {},
  CreatedSdkKey: { sdkKey: SdkKeySchema },
  DeletedSdkKey: { isAsking: Schema.Boolean, name: Schema.String },
  FinishedCreation: {},
  LostRights: {},
  PressedCreate: {},
  PressedDelete: { sdkKey: SdkKeySchema },
  PressedRetry: {},
  RefusedDeletion: { name: Schema.String, problem: ChangeProblemSchema },
  RefusedSdkKey: { name: Schema.String, problem: ChangeProblemSchema },
  RequestedCloseDialog: {},
  WantedMore: {},
});

const Title = Html.ref("SdkKeysTitle", "h2");

const afterQuestion = ({ hasNewKey }: { readonly hasNewKey: boolean }) =>
  hasNewKey ? "create" : "none";

const SdkKeysPartNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    ...pagedSdkKeys.model,
    asked: Schema.Option(SdkKeySchema),
    dialog: Schema.Literals(["create", "delete", "none"]),
    hasNewKey: Schema.Boolean,
    newest: newestSchema(SdkKeySchema),
    news: Schema.Option(ChangeNews),
  }),
  name: "SdkKeysPart",
  props: Schema.Struct({
    canManage: Schema.Boolean,
    environment: EnvironmentSchema,
    route: AppRoute.subset(["Settings"]),
  }),
  queries: pagedSdkKeys.queries(() => Message.ArrivedKeys()),
  reads: { i18n: Texts },
  restore: (model) => ({
    ...pagedSdkKeys.restore(whenBack(model)),
    hasNewKey: false,
    newest: Option.none(),
  }),
}).make({
  init: () => ({
    ...pagedSdkKeys.init,
    asked: Option.none(),
    dialog: "none",
    hasNewKey: false,
    newest: Option.none(),
    news: Option.none(),
  }),
  onPropsChange: (props, previous) =>
    whenRightsGo(() => Message.LostRights())(props, previous) ??
    (props.route.search.query === previous.route.search.query
      ? undefined
      : Message.ChangedSearch()),
  subscriptions: (page) => [pagedSdkKeys.isReturning(page) && Router.unsettled],
  update: {
    ArrivedKeys: (state) =>
      state.evolve({
        ...pagedSdkKeys.heard(state),
        newest: (newest) => afterAnswer(newest, state.queries.current),
      }),
    ChangedSearch: (state) => state.evolve({ newest: Option.none() }),
    CreatedSdkKey: (state, { sdkKey }) =>
      state.evolve({
        dialog: (dialog) => (dialog === "none" ? "create" : dialog),
        hasNewKey: true,
        newest: Option.some({ isMissed: false, item: sdkKey }),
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
    PressedCreate: (state) =>
      state.evolve({ ...opening("create"), newest: Option.none() }),
    PressedDelete: (state, { sdkKey }) =>
      state.evolve({
        ...opening("delete"),
        asked: Option.some(sdkKey),
        newest: Option.none(),
      }),
    PressedRetry: (state) => state.run(pagedSdkKeys.repeat(state)),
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
    WantedMore: (state) => state.evolve(pagedSdkKeys.more(state)),
  },
  view: (html, { asked, dialog, newest, news }) => {
    const { canManage, environment, route } = html.props;
    const { current } = html.queries;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);

    const shown = pagedSdkKeys.read(html);
    const { answer, page } = shown;

    const added = newest.pipe(
      Option.filter(({ isMissed }) => isMissed),
      Option.map(({ item: { lastCharacters, name } }) =>
        texts.text("sdkKeys.added", { characters: lastCharacters, name })
      )
    );

    const create = (variant: "framed" | "primary") =>
      AddButton(html, {
        label: texts.text("sdkKeys.create"),
        onPress: Message.PressedCreate(),
        variant,
      });

    const nothing = SectionNote(
      html,
      texts.text("sdkKeys.none", { name: environment.name }),
      canManage ? [create("primary")] : undefined
    );

    return html.div.children(
      ...PagedSection(html, {
        i18n,
        shown,
        action:
          canManage && page !== undefined && page.total > 0
            ? [create("framed")]
            : undefined,
        id: "sdk-keys",
        lead: texts.text("sdkKeys.lead"),
        list: (loaded) =>
          loaded.total === 0
            ? nothing
            : SdkKeyList(html, {
                onEmit: {
                  PressedDelete: (pressed) => Message.PressedDelete(pressed),
                  WantedMore: () => Message.WantedMore(),
                },
                props: {
                  answer,
                  canManage,
                  route,
                  labelledBy: "sdk-keys",
                  page: loaded,
                },
              }),
        news: Arr.join(
          Arr.getSomes([Option.fromUndefinedOr(changeNews(i18n, news)), added]),
          " "
        ),
        onRetry: Message.PressedRetry(),
        result: current,
        title: texts.text("sdkKeys.title"),
        titleRef: Title,
      }),
      CreateSdkKey(html, {
        onEmit: {
          CreatedSdkKey: (created) => Message.CreatedSdkKey(created),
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
              text: texts.text("sdkKeys.deleteText", {
                characters: sdkKey.lastCharacters,
              }),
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
