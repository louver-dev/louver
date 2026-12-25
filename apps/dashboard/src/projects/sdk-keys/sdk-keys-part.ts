import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { SdkKeySchema } from "@louver/contracts/sdk/key";
import * as Arr from "effect/Array";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "../../api/services/louver-client.ts";
import { AddButton } from "../../components/form/add-button.ts";
import { ListSection } from "../../components/list-section.ts";
import { loadAgain } from "../../components/page-state/load.ts";
import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import { Change, ChangeQuestion } from "../changes/change-question.ts";
import { CreateSdkKey } from "./create-sdk-key.ts";
import { ListSdkKeys } from "./list-sdk-keys.ts";
import { SdkKeyTable } from "./sdk-key-table.ts";

const Message = UiSchema.TaggedEnum({
  Asked: { sdkKey: SdkKeySchema },
  Closed: {},
  Created: {},
  Deleted: { name: Schema.String },
  Finished: {},
  PressedCreate: {},
  PressedRetry: {},
});

const Reload = loadAgain(ListSdkKeys);
const Title = Html.ref("SdkKeysTitle", "h2");

const SdkKeysPartNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    asked: Schema.Option(SdkKeySchema),
    deleted: Schema.Option(Schema.String),
    dialog: Schema.Literals(["create", "delete", "none"]),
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
}).make({
  init: () => ({
    asked: Option.none(),
    deleted: Option.none(),
    dialog: "none",
  }),
  update: {
    Asked: (state, { sdkKey }) =>
      state.set({
        asked: Option.some(sdkKey),
        deleted: Option.none(),
        dialog: "delete",
      }),
    Closed: (state) => state.evolve({ dialog: "none" }),
    Created: (state) => state.evolve({ dialog: "create" }),
    Deleted: (state, { name }) =>
      state
        .evolve({ deleted: Option.some(name), dialog: "none" })
        .run(Reload.make())
        .run(HtmlCommand.focus(Title, () => Component.noop)),
    Finished: (state) =>
      state
        .evolve({ dialog: "none" })
        .run(HtmlCommand.focus(Title, () => Component.noop)),
    PressedCreate: (state) =>
      state.evolve({ deleted: Option.none(), dialog: "create" }),
    PressedRetry: (state) => state.run(Reload.make()),
  },
  view: (html, { asked, deleted, dialog }) => {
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
              ? (sdkKey) => Message.Asked({ sdkKey })
              : undefined,
          }),
        news: deleted.pipe(
          Option.map((name) => texts.text("deleted", { name })),
          Option.getOrUndefined
        ),
        onRetry: Message.PressedRetry(),
        result: sdkKeys,
        title: texts.text("sdkKeys.title"),
        titleRef: Title,
      }),
      CreateSdkKey(html, {
        onEmit: {
          Closed: () => Message.Closed(),
          Created: () => Message.Created(),
          Finished: () => Message.Finished(),
        },
        props: { environment, isOpen: dialog === "create" },
      }),
      Option.match(asked, {
        onNone: () => false,
        onSome: (sdkKey) =>
          ChangeQuestion(html, {
            key: sdkKey.id,
            onEmit: {
              Closed: () => Message.Closed(),
              Done: () => Message.Deleted({ name: sdkKey.name }),
            },
            props: {
              change: Change.DeleteSdkKey({
                environmentId: environment.id,
                projectId: environment.projectId,
                sdkKeyId: sdkKey.id,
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
