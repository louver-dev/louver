import { FilterNameSchema } from "@louver/contracts/flag/list/question";
import { FlagStateSchema } from "@louver/contracts/flag/serving";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import type * as Html from "effect/ui/html/Html";

import type { FilterName } from "../../domain/filters.ts";
import type { listFlags } from "../../domain/flag-list.ts";
import type { Translator } from "../../texts/i18n.ts";
import { StateIcon } from "./state-icon.ts";

const isState = Schema.is(FlagStateSchema);

/** The filters of the list with the texts and the signs of their options, for a menu or a form. */
export const facetsOf = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly list: ReturnType<typeof listFlags>;
    readonly personOf: (userId: string | null) => string;
  }
) => {
  const { i18n, list, personOf } = options;

  const labels = {
    maintainer: (id: string) =>
      id === "" ? i18n.text("flags.filter.nobody") : personOf(id),
    state: (state: string) =>
      isState(state) ? i18n.text(`flags.state.${state}`) : state,
    tag: (tag: string) => tag,
  } satisfies Record<FilterName, (value: string) => string>;

  return Arr.map(FilterNameSchema.literals, (filter) => {
    const items = Arr.map(
      list.filters[filter],
      ({ count, isPicked, value }) => ({
        isPicked,
        value,
        count: i18n.number(count),
        isEmpty: count === 0,
        label: labels[filter](value),
        sign:
          filter === "state" && isState(value)
            ? StateIcon(html, value)
            : undefined,
      })
    );

    return {
      filter,
      items,
      name: i18n.text(
        filter === "state" ? "flags.filter.state" : `flags.column.${filter}`
      ),
      picked: Arr.map(
        Arr.filter(items, ({ isPicked }) => isPicked),
        ({ label }) => label
      ),
    };
  });
};
