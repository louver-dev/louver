import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";

import { Texts } from "../../texts/i18n.ts";
import type { Translator } from "../../texts/i18n.ts";
import { Page } from "../page.ts";

/** The texts of an area that say what its page will show. */
export type AreaTexts = (i18n: Translator) => {
  readonly text: (key: "items" | "lead" | "title") => string;
};

const Upcoming = <M>(
  html: Html.H<M>,
  options: { readonly i18n: Translator; readonly texts: ReturnType<AreaTexts> }
) => {
  const { i18n, texts } = options;

  return html.div.children(
    html.p.class("max-w-[68ch] text-soft").children(texts.text("lead")),
    html.section
      .class("mt-6 max-w-140 rounded-lg border border-dashed border-edge p-5")
      .children(
        html.h2.class("font-bold").children(i18n.text("upcoming.note")),
        html.ul
          .class("mt-2.5 grid list-disc gap-1.5 pl-4.5 text-soft")
          .children(
            Arr.map(Str.split(texts.text("items"), "\n"), (item) =>
              html.li.key(item).children(item)
            )
          )
      )
  );
};

/** A page that is not built yet, with its title and what it will show. */
export const upcomingPage = (name: string, areaTexts: AreaTexts) =>
  Html.component({
    name,
    message: Schema.Never,
    model: Schema.Struct({}),
    reads: { i18n: Texts },
  }).make({
    head: ({ reads }) => [Head.title(areaTexts(reads.i18n).text("title"))],
    init: () => ({}),
    update: (state) => state.model,
    view: (html) => {
      const { i18n } = html.reads;
      const texts = areaTexts(i18n);

      return Page(html, {
        children: [Upcoming(html, { i18n, texts })],
        title: texts.text("title"),
      });
    },
  });
