import { isSearch } from "@louver/contracts/list/search";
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
import { AppRoute } from "#dashboard/routes.ts";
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
 * `page` is what the server answered last, and `answer` says whether that is for this address. A
 * short list has no search, unless it `hasAlways` one, the address has a text for it, or the person
 * has searched here before.
 */
export const ListWithSearch = Html.component({
  message: Message,
  model: Schema.Struct({ hasSearched: Schema.Boolean }),
  name: "ListWithSearch",
  props: Schema.Struct({
    answer: AnswerSchema,
    hasAlways: Schema.Boolean,
    page: Schema.Struct({
      count: Schema.Natural,
      question: Schema.Struct({ query: Schema.String }),
      total: Schema.Natural,
    }),
    route: AppRoute.subset(["Settings", "Users"]),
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
  init: () => ({ hasSearched: false }),
  update: {
    TypedQuery: (state, { query }) =>
      state
        .evolve({ hasSearched: true })
        .run(...typeSearch(state.props.route, query, SearchInput)),
  },
  view: (html, { hasSearched }) => {
    const { answer, hasAlways, page, route, texts } = html.props;
    const { count, question, total } = page;
    const { i18n } = html.reads;
    const { query } = route.search;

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
        search:
          hasAlways || hasSearch({ hasSearched, query, total })
            ? {
                i18n,
                label: texts.search,
                onUpdate: onSearch,
                ref: SearchInput,
                value: query,
              }
            : undefined,
        status: isSearch(question.query) ? texts.countOf : undefined,
      })
    );
  },
});
