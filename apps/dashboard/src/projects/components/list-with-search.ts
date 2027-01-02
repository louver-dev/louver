import { isSearch } from "@louver/contracts/list/search";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import {
  SearchPlaceSchema,
  searchedIn,
  typeSearch,
} from "#dashboard/components/filters/list-search.ts";
import {
  NoHits,
  SearchedRows,
} from "#dashboard/components/filters/searched-rows.ts";
import { AnswerSchema } from "#dashboard/projects/queries/paged/loaded.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Message = UiSchema.TaggedEnum({
  TypedQuery: { query: Schema.String },
});

const SearchInput = Html.ref("RowSearch", "input");

const onSearch = (query: string) => Message.TypedQuery({ query });

/**
 * A list with the search that the address has, how many things it found, and a text in place of the
 * slot `rows` if it found nothing. Take `SearchedRows` for a list that shows something of its own
 * beside the search.
 *
 * `page` is what the server answered last, and `answer` says whether that is for this address. Show
 * something else if the list is empty, because then there is nothing to search.
 */
export const ListWithSearch = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "ListWithSearch",
  props: Schema.Struct({
    answer: AnswerSchema,
    page: Schema.Struct({
      count: Schema.Natural,
      question: Schema.Struct({ query: Schema.String }),
    }),
    place: SearchPlaceSchema,
    texts: Schema.Struct({
      countOf: Schema.String,
      noHits: Schema.String,
      noHitsTitle: Schema.String,
      search: Schema.String,
    }),
  }),
  reads: { i18n: Texts },
  restore: false,
  slots: ["rows"],
}).make({
  init: () => ({}),
  update: {
    TypedQuery: (state, { query }) =>
      state.run(...typeSearch(state.props.place, query, SearchInput)),
  },
  view: (html) => {
    const { answer, page, place, texts } = html.props;
    const { count, question } = page;
    const { i18n } = html.reads;

    return html.div.children(
      ...SearchedRows(html, {
        answer,
        rows:
          count === 0
            ? NoHits(html, {
                i18n,
                lead: texts.noHits,
                onClear: onSearch(""),
                title: texts.noHitsTitle,
              })
            : html.slots.rows,
        search: {
          i18n,
          label: texts.search,
          onUpdate: onSearch,
          ref: SearchInput,
          value: searchedIn(place),
        },
        status: isSearch(question.query) ? texts.countOf : undefined,
      })
    );
  },
});
