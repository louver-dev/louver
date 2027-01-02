import { Button } from "@louver/ui/button";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { AnswerSchema } from "#dashboard/projects/queries/paged/loaded.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { ListWithSearch } from "./list-with-search.ts";
import { NextRow, PagedRows, focusRow } from "./paged-rows.ts";

const Events = UiSchema.TaggedEnum({
  PressedDelete: { key: Schema.String },
  WantedMore: {},
});

const Message = UiSchema.TaggedEnum({
  FocusedRow: { place: Schema.Natural },
  PressedDelete: { key: Schema.String },
  WantedMore: {},
});

/**
 * A table of the settings with the search that the address has. Each row has a name and two more
 * columns, and with `canDelete` a button that asks to delete it.
 *
 * `page` is what the server answered last, and `answer` says whether that is for this address. The
 * texts come from the `part` of the settings. `PressedDelete` has the `key` of a row, and `WantedMore`
 * asks for more rows and can come several times.
 */
export const SettingsList = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    firstNew: Schema.optional(Schema.Natural),
  }),
  name: "SettingsList",
  props: Schema.Struct({
    answer: AnswerSchema,
    canDelete: Schema.Boolean,
    columns: Schema.Tuple([Schema.String, Schema.String, Schema.String]),
    /** The id of the heading that names the list. */
    labelledBy: Schema.String,
    page: Schema.Struct({
      asked: Schema.Natural,
      count: Schema.Natural,
      question: Schema.Struct({ query: Schema.String }),
      total: Schema.Natural,
    }),
    part: Schema.Literals(["attributes", "sdkKeys"]),
    route: AppRoute.subset(["Settings"]),
    rows: Schema.Array(
      Schema.Struct({
        cells: Schema.Tuple([Schema.String, Schema.String]),
        key: Schema.String,
        /** What the button calls the row, for screen readers. */
        label: Schema.String,
        note: Schema.String,
        title: Schema.String,
      })
    ),
  }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({}),
  update: {
    FocusedRow: (state, { place }) =>
      state.evolve({ firstNew: place }).run(focusRow),
    PressedDelete: (state, pressed) => state.emit(pressed),
    WantedMore: (state, wanted) => state.emit(wanted),
  },
  view: (html, { firstNew }) => {
    const { answer, canDelete, columns, labelledBy, page, part, route, rows } =
      html.props;

    const { i18n } = html.reads;
    const { text } = settingsTexts(i18n);
    const { query } = page.question;
    const remove = text("delete");

    return ListWithSearch(html, {
      props: {
        answer,
        page,
        place: { field: "query", route },
        texts: {
          countOf: text(`${part}.countOf`, {
            count: page.total,
            shown: i18n.number(page.count),
          }),
          noHits: text(`${part}.noHits`, { query }),
          noHitsTitle: text(`${part}.noHitsTitle`),
          search: text(`${part}.search`),
        },
      },
      slots: {
        rows: html.div.class("@container kept-height").children(
          ...PagedRows(html, {
            columns,
            labelledBy,
            actionColumn: canDelete ? remove : undefined,
            end: text(`${part}.mostShown`, { rows: i18n.number(rows.length) }),
            more: text(`${part}.more`),
            onFocus: (place) => Message.FocusedRow({ place }),
            onMore: Message.WantedMore(),
            page: {
              ...page,
              rows,
              question: { language: i18n.language, query },
            },
            rowLook: "text-[3.6875rem] @max-2xl:text-[6.4375rem]",
            rows: Arr.map(
              rows,
              ({ cells, key, label, note, title }, place) => ({
                key,
                note,
                title,
                action: canDelete
                  ? Button(html, {
                      isDanger: true,
                      onPress: Message.PressedDelete({ key }),
                      variant: "quiet",
                    })
                      .attr("aria-label", `${remove}: ${label}`)
                      .children(remove)
                  : undefined,
                cells: Arr.map(cells, (cell) => ({ text: cell })),
                nameRef: place === firstNew ? NextRow : undefined,
              })
            ),
          })
        ),
      },
    });
  },
});
