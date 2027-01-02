import { SdkKeySchema } from "@louver/contracts/sdk/key";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { ListWithSearch } from "#dashboard/projects/components/list-with-search.ts";
import { focusRow } from "#dashboard/projects/components/paged-rows.ts";
import { AnswerSchema } from "#dashboard/projects/queries/paged/loaded.ts";
import { ShownSdkKeysSchema } from "#dashboard/projects/queries/project/list-sdk-keys.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { SdkKeyTable } from "./sdk-key-table.ts";

const Events = UiSchema.TaggedEnum({
  PressedDelete: { sdkKey: SdkKeySchema },
  WantedMore: {},
});

const Message = UiSchema.TaggedEnum({
  FocusedKey: { place: Schema.Natural },
  PressedDelete: { sdkKey: SdkKeySchema },
  WantedMore: {},
});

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
  init: () => ({}),
  update: {
    FocusedKey: (state, { place }) =>
      state.evolve({ firstNew: place }).run(focusRow),
    PressedDelete: (state, pressed) => state.emit(pressed),
    WantedMore: (state, wanted) => state.emit(wanted),
  },
  view: (html, { firstNew }) => {
    const { answer, canManage, labelledBy, page, route } = html.props;
    const { i18n } = html.reads;
    const { text } = settingsTexts(i18n);

    return ListWithSearch(html, {
      props: {
        answer,
        page,
        hasAlways: false,
        place: { field: "query", route },
        texts: {
          countOf: text("sdkKeys.countOf", {
            count: page.total,
            shown: i18n.number(page.count),
          }),
          noHits: text("sdkKeys.noHits", { query: page.question.query }),
          noHitsTitle: text("sdkKeys.noHitsTitle"),
          search: text("sdkKeys.search"),
        },
      },
      slots: {
        rows: SdkKeyTable(html, {
          i18n,
          labelledBy,
          page,
          firstNew,
          onDelete: canManage
            ? (sdkKey) => Message.PressedDelete({ sdkKey })
            : undefined,
          onFocus: (place) => Message.FocusedKey({ place }),
          onMore: Message.WantedMore(),
        }),
      },
    });
  },
});
