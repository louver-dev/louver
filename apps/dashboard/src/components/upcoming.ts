import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";

import { Texts } from "../i18n.ts";
import type { Translator } from "../i18n.ts";
import { Page } from "./page.ts";

/** The pages that have a text about what they will show. */
export type Area =
  | "assistants"
  | "auditLog"
  | "consent"
  | "flag"
  | "flags"
  | "profile"
  | "segments"
  | "settings"
  | "users";

/** Says what a page will show, for a page that is not built yet. */
export const Upcoming = <M>(
  html: Html.H<M>,
  options: { readonly area: Area; readonly i18n: Translator }
) => {
  const { area, i18n } = options;

  return html.div.children(
    html.p
      .class("max-w-[68ch] text-soft")
      .children(i18n.text(`upcoming.${area}.lead`)),
    html.section
      .class("mt-6 max-w-140 rounded-lg border border-dashed border-edge p-5")
      .children(
        html.h2.class("font-bold").children(i18n.text("upcoming.note")),
        html.ul
          .class("mt-2.5 grid list-disc gap-1.5 pl-4.5 text-soft")
          .children(
            Arr.map(
              Str.split(i18n.text(`upcoming.${area}.items`), "\n"),
              (item) => html.li.key(item).children(item)
            )
          )
      )
  );
};

/** A page that is not built yet, with its title and what it will show. */
export const upcomingPage = (name: string, area: Area) =>
  Html.component({
    name,
    message: Schema.Never,
    model: Schema.Struct({}),
    reads: { i18n: Texts },
  }).make({
    head: ({ reads }) => [
      Head.title(reads.i18n.text(`upcoming.${area}.title`)),
    ],
    init: () => ({}),
    update: (state) => state.model,
    view: (html) => {
      const { i18n } = html.reads;

      return Page(html, {
        children: [Upcoming(html, { area, i18n })],
        title: i18n.text(`upcoming.${area}.title`),
      });
    },
  });
