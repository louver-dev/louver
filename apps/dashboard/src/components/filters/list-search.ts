import { withoutSecrets } from "@louver/contracts/secret";
import { SearchField } from "@louver/ui/search-field";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import type * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import type * as Renderer from "effect/ui/Renderer";
import * as Router from "effect/ui/Router";

import { AppRoute } from "#dashboard/routes.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const mostWithoutSearch = 10;

/** Whether a list of so many things has a search and says how long it is. A person sees all of a shorter one at once. */
export const isLongList = (total: number) => total > mostWithoutSearch;

/** Whether a list has its search. A short one has none, unless the address has a text for it or the person has searched here before. */
export const hasSearch = ({
  hasSearched,
  query,
  total,
}: {
  readonly hasSearched: boolean;
  readonly query: string;
  readonly total: number;
}) => hasSearched || isLongList(total) || !Str.isEmpty(query);

/** Where the address of a page has the text of a search. The page with the assistants and the tokens has a `field` for each of its two lists. */
export const SearchPlaceSchema = Schema.Union([
  Schema.Struct({
    field: Schema.Literal("query"),
    route: AppRoute.subset(["Flags", "Segments", "Settings", "Users"]),
  }),
  Schema.Struct({
    field: Schema.Literal("flags"),
    route: AppRoute.subset(["Segment"]),
  }),
  Schema.Struct({
    field: Schema.Literals(["assistants", "tokens"]),
    route: AppRoute.subset(["Assistants"]),
  }),
]);

/** The text that the address has for a search. */
export const searchedIn = (place: typeof SearchPlaceSchema.Type) => {
  if (place.field === "query") {
    return place.route.search.query;
  }

  return place.field === "flags"
    ? (place.route.search.flags ?? "")
    : place.route.search[place.field];
};

const writeSearch = (place: typeof SearchPlaceSchema.Type, query: string) => {
  if (place.field === "query") {
    return Router.patchSearch(AppRoute, place.route, { query });
  }

  return place.field === "flags"
    ? Router.patchSearch(AppRoute, place.route, {
        flags: Str.isEmpty(query) ? undefined : query,
      })
    : Router.patchSearch(AppRoute, place.route, { [place.field]: query });
};

/** For `state.run(...)` after an update of a search: writes the text into the address, without the secrets of Louver in it. After the button cleared the text, it moves the focus to `input`, because the button goes away. */
export const typeSearch = (
  place: typeof SearchPlaceSchema.Type,
  typed: string,
  input: Renderer.Ref<HTMLInputElement>
) => {
  const query = withoutSecrets(typed);

  return [
    writeSearch(place, query).pipe(Command.asNoop),
    ...(Str.isEmpty(query)
      ? [HtmlCommand.Focus.make({ ref: input }).pipe(Command.asNoop)]
      : []),
  ];
};

/** The search of a list, whose text is in the address. Its button to clear the text also sends `onUpdate`, with an empty text: move the focus to `ref` then, because the button goes away. */
export const ListSearch = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly label: string;
    readonly onUpdate: (query: string) => M;
    readonly ref: Renderer.Ref<HTMLInputElement>;
    readonly value: string;
  }
) => {
  const { i18n, label, onUpdate, ref, value } = options;

  return html.search
    .attr("aria-label", label)
    .class(
      "max-w-85 min-w-45 flex-1 max-tablet:max-w-none max-tablet:flex-[1_0_100%]"
    )
    .children(
      SearchField(html, {
        clear: {
          label: i18n.text("flags.searchClear"),
          onPress: onUpdate(""),
        },
        element: html.input.ref(ref).attrs({
          autocapitalize: "none",
          autocorrect: "off",
          enterkeyhint: "search",
        }),
        label,
        onUpdate,
        value,
      })
    );
};
