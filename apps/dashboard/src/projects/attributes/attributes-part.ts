import { ListedAttributeSchema } from "@louver/contracts/list/attributes/answer";
import { ProjectSchema } from "@louver/contracts/project/project";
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
} from "#dashboard/projects/changes/change-news.ts";
import { ChangeProblemSchema } from "#dashboard/projects/changes/change-problem.ts";
import {
  Change,
  ChangeQuestion,
} from "#dashboard/projects/changes/change-question.ts";
import { PagedSection } from "#dashboard/projects/components/paged-section.ts";
import { SettingsList } from "#dashboard/projects/components/settings-list.ts";
import { SearchAttributes } from "#dashboard/projects/queries/project/search-attributes.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { attributeKey, attributeRow, sourceOf } from "./attribute-row.ts";
import { EnterAttribute } from "./enter-attribute.ts";
import { pagedAttributes } from "./paged-attributes.ts";

const ChangedSchema = Schema.Struct({
  isAsking: Schema.Boolean,
  name: Schema.String,
});

const Message = UiSchema.TaggedEnum({
  ArrivedAttributes: {},
  DeletedAttribute: ChangedSchema.fields,
  EnteredAttribute: ChangedSchema.fields,
  FoundOutdated: {},
  PressedDelete: { key: Schema.String },
  PressedEnter: {},
  PressedRetry: {},
  RefusedChange: { name: Schema.String, problem: ChangeProblemSchema },
  RequestedCloseDialog: {},
  WantedMore: {},
});

const Title = Html.ref("AttributesTitle", "h2");

const rowWith = (
  rows: readonly (typeof ListedAttributeSchema.Type)[] | undefined,
  key: string
) => Arr.findFirst(rows ?? [], (one) => attributeKey(one) === key);

const afterChange = (
  { isAsking, name }: typeof ChangedSchema.Type,
  news: (about: { readonly name: string }) => typeof ChangeNews.Type
) => ({
  dialog: (dialog: "delete" | "enter" | "none") => (isAsking ? "none" : dialog),
  news: Option.some(news({ name })),
});

const AttributesPartNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    ...pagedAttributes.model,
    asked: Schema.Option(ListedAttributeSchema),
    dialog: Schema.Literals(["delete", "enter", "none"]),
    news: Schema.Option(ChangeNews),
  }),
  name: "AttributesPart",
  props: Schema.Struct({
    canEdit: Schema.Boolean,
    project: ProjectSchema,
    route: AppRoute.subset(["Settings"]),
  }),
  queries: pagedAttributes.queries(() => Message.ArrivedAttributes()),
  reads: { i18n: Texts },
  restore: (model) => pagedAttributes.restore(whenBack(model)),
}).make({
  init: () => ({
    ...pagedAttributes.init,
    asked: Option.none(),
    dialog: "none",
    news: Option.none(),
  }),
  subscriptions: (page) => [
    pagedAttributes.isReturning(page) && Router.unsettled,
  ],
  update: {
    ArrivedAttributes: (state) => {
      const { asked, dialog } = state.model;
      const { page } = pagedAttributes.read(state);
      const next = state.evolve(pagedAttributes.heard(state));

      const gone = asked.pipe(
        Option.filter(
          (one) =>
            dialog === "delete" &&
            page !== undefined &&
            Option.isNone(rowWith(page.rows, attributeKey(one)))
        )
      );

      return Option.match(gone, {
        onNone: () => next,
        onSome: ({ attribute }) =>
          next
            .evolve({
              dialog: "none",
              news: Option.some(ChangeNews.Gone({ name: attribute })),
            })
            .run(...focusAfter(Title, "none")),
      });
    },
    DeletedAttribute: (state, deleted) =>
      state
        .evolve(afterChange(deleted, ChangeNews.Deleted))
        .run(...(deleted.isAsking ? focusAfter(Title, "none") : [])),
    EnteredAttribute: (state, entered) =>
      state
        .evolve(afterChange(entered, ChangeNews.Saved))
        .run(...(entered.isAsking ? focusAfter(Title, "none") : [])),
    FoundOutdated: (state) => state.run(pagedAttributes.refresh.make()),
    PressedDelete: (state, { key }) =>
      state.evolve({
        ...opening("delete"),
        asked: rowWith(pagedAttributes.read(state).page?.rows, key),
      }),
    PressedEnter: (state) => state.evolve(opening("enter")),
    PressedRetry: (state) => state.run(pagedAttributes.repeat(state)),
    RefusedChange: (state, refused) =>
      state.evolve({ news: Option.some(ChangeNews.Unchanged(refused)) }),
    RequestedCloseDialog: (state) =>
      state
        .evolve({ dialog: "none" })
        .run(
          ...focusAfterClose(Title, "none", { canManage: state.props.canEdit })
        ),
    WantedMore: (state) => state.evolve(pagedAttributes.more(state)),
  },
  view: (html, { asked, dialog, news }) => {
    const { canEdit, project, route } = html.props;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);

    const shown = pagedAttributes.read(html);
    const { answer, page } = shown;

    const question = Option.map(asked, (one) =>
      Option.getOrElse(rowWith(page?.rows, attributeKey(one)), () => one)
    );

    const enter = (variant: "framed" | "primary") =>
      AddButton(html, {
        label: texts.text("attributes.enter"),
        onPress: Message.PressedEnter(),
        variant,
      });

    return html.div.children(
      ...PagedSection(html, {
        i18n,
        shown,
        action:
          canEdit && page !== undefined && page.total > 0
            ? [enter("framed")]
            : undefined,
        id: "attributes",
        lead: texts.text("attributes.lead"),
        list: (loaded) => {
          if (loaded.total === 0) {
            return SectionNote(
              html,
              texts.text(canEdit ? "attributes.none" : "attributes.noneToRead"),
              canEdit ? [enter("primary")] : undefined
            );
          }

          return SettingsList(html, {
            onEmit: {
              PressedDelete: (pressed) => Message.PressedDelete(pressed),
              WantedMore: () => Message.WantedMore(),
            },
            props: {
              answer,
              route,
              canDelete: canEdit,
              columns: [
                texts.text("attributes.attribute"),
                texts.text("attributes.values"),
                texts.text("attributes.source"),
              ],
              labelledBy: "attributes",
              page: loaded,
              part: "attributes",
              rows: Arr.map(loaded.rows, (one) => attributeRow(i18n, one)),
            },
          });
        },
        news: changeNews(i18n, news),
        onRetry: Message.PressedRetry(),
        result: html.queries.current,
        title: texts.text("attributes.title"),
        titleRef: Title,
        watched: {
          newest: html.queries.version,
          onOutdated: Message.FoundOutdated(),
          shown: html.queries.current,
        },
      }),
      EnterAttribute(html, {
        onEmit: {
          EnteredAttribute: (entered) => Message.EnteredAttribute(entered),
          RefusedAttribute: (refused) => Message.RefusedChange(refused),
          RequestedClose: () => Message.RequestedCloseDialog(),
        },
        props: { isOpen: dialog === "enter", projectId: project.id },
      }),
      Option.match(question, {
        onNone: () => false,
        onSome: ({ attribute, kind, sources }) =>
          ChangeQuestion(html, {
            onEmit: {
              MadeChange: ({ change, isAsking }) =>
                Message.DeletedAttribute({ isAsking, name: change.name }),
              RefusedChange: (refused) => Message.RefusedChange(refused),
              RequestedClose: () => Message.RequestedCloseDialog(),
            },
            props: {
              change: Change.DeleteAttribute({
                name: attribute,
                ref: { attribute, kind, projectId: project.id },
              }),
              confirm: texts.text("delete"),
              isOpen: dialog === "delete",
              text: texts.text(
                `attributes.deleteTexts.${sourceOf({ sources })}`
              ),
              title: texts.text("attributes.deleteTitle", {
                kind,
                name: attribute,
              }),
            },
          }),
      })
    );
  },
});

/** The attributes of the users of a project: what its apps describe, and what people entered. */
export const AttributesPart = AttributesPartNoDeps.pipe(
  Component.provide(
    SearchAttributes.layer.pipe(Layer.provide(LouverClient.layer))
  )
);
