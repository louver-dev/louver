import { SearchField } from "@louver/ui/search-field";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";

import type { Translator } from "#dashboard/texts/i18n.ts";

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
