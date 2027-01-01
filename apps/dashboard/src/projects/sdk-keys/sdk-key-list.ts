import { isSearch } from "@louver/contracts/list/search";
import { SdkKeySchema } from "@louver/contracts/sdk/key";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import {
  hasSearch,
  typeSearch,
} from "#dashboard/components/filters/list-search.ts";
import {
  NoHits,
  SearchedRows,
} from "#dashboard/components/filters/searched-rows.ts";
import { AnswerSchema } from "#dashboard/projects/queries/paged/loaded.ts";
import { ShownSdkKeysSchema } from "#dashboard/projects/queries/project/list-sdk-keys.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { SdkKeyTable, focusSdkKey } from "./sdk-key-table.ts";

const Events = UiSchema.TaggedEnum({
  PressedDelete: { sdkKey: SdkKeySchema },
  WantedMore: {},
});

const Message = UiSchema.TaggedEnum({
  FocusedKey: { place: Schema.Natural },
  PressedDelete: { sdkKey: SdkKeySchema },
  TypedQuery: { query: Schema.String },
  WantedMore: {},
});

const SearchInput = Html.ref("SdkKeySearch", "input");

/**
 * The SDK keys of an environment, and the search that the address has. `page` is what the server
 * answered last, and `answer` says whether that is for this address. `PressedDelete` comes only with
 * `canManage`, and `WantedMore` asks for more rows and can come several times.
 */
export const SdkKeyList = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    firstNew: Schema.optional(Schema.Natural),
    hasSearched: Schema.Boolean,
  }),
  name: "SdkKeyList",
  props: Schema.Struct({
    answer: AnswerSchema,
    canManage: Schema.Boolean,
    /** The id of the heading that names the list. */
    labelledBy: Schema.String,
    page: ShownSdkKeysSchema,
    route: AppRoute.subset(["Settings"]),
  }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ hasSearched: false }),
  update: {
    FocusedKey: (state, { place }) =>
      state.evolve({ firstNew: place }).run(focusSdkKey),
    PressedDelete: (state, pressed) => state.emit(pressed),
    TypedQuery: (state, { query }) =>
      state
        .evolve({ hasSearched: true })
        .run(...typeSearch(state.props.route, query, SearchInput)),
    WantedMore: (state, wanted) => state.emit(wanted),
  },
  view: (html, model) => {
    const { answer, canManage, labelledBy, page, route } = html.props;
    const { i18n } = html.reads;
    const { text } = settingsTexts(i18n);
    const { count, question, total } = page;
    const { query } = route.search;

    const rows =
      count === 0
        ? NoHits(html, {
            i18n,
            lead: text("sdkKeys.noHits", { query: question.query }),
            onClear: Message.TypedQuery({ query: "" }),
            title: text("sdkKeys.noHitsTitle"),
          })
        : SdkKeyTable(html, {
            i18n,
            labelledBy,
            page,
            firstNew: model.firstNew,
            onDelete: canManage
              ? (sdkKey) => Message.PressedDelete({ sdkKey })
              : undefined,
            onFocus: (place) => Message.FocusedKey({ place }),
            onMore: Message.WantedMore(),
          });

    return html.div.children(
      ...SearchedRows(html, {
        answer,
        rows,
        search: hasSearch({ ...model, query, total })
          ? {
              i18n,
              label: text("sdkKeys.search"),
              onUpdate: (typed) => Message.TypedQuery({ query: typed }),
              ref: SearchInput,
              value: query,
            }
          : undefined,
        status: isSearch(question.query)
          ? text("sdkKeys.countOf", {
              count: total,
              shown: i18n.number(count),
            })
          : undefined,
      })
    );
  },
});
