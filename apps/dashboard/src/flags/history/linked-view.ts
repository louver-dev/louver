import { LinkButton } from "@louver/ui/button";
import type * as Html from "effect/ui/html/Html";

import { FocusIfLost } from "#dashboard/components/page/focus-next.ts";
import { Empty } from "#dashboard/components/placeholder/empty.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** Takes the place of the history when the address leads to a version that does not exist. `newest` is the number of the version in use, and `href` leads to the whole history. */
export const MissingRevision = <M>(
  html: Html.H<M>,
  options: {
    readonly environmentName: string;
    readonly href: string;
    readonly i18n: Translator;
    readonly newest: number;
    readonly revision: number;
  }
) => {
  const { environmentName, href, i18n, newest, revision } = options;

  return Empty(html, {
    action: [LinkButton(html, { href }).children(i18n.text("history.whole"))],
    lead: i18n.text("history.missing.lead", {
      environment: environmentName,
      newest: `${newest}`,
    }),
    title: i18n.text("history.missing.title", { revision: `${revision}` }),
  });
};

/** The `region` around the versions. A draft changes nothing in it, so it shows before the drafts of the browser are there. If they begin at the version of the address, pass `wholeHref`. `whole` is the link to all of them, for the start of the region. */
export const HistoryRegion = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly wholeHref: string | undefined;
  }
) => {
  const { i18n, wholeHref } = options;

  const region = html.section
    .attrs({ "aria-label": i18n.text("flag.view.history"), tabindex: "-1" })
    .class("visible outline-none");

  return wholeHref === undefined
    ? { whole: false as const, region: region.onMount(FocusIfLost()) }
    : {
        whole: LinkButton(html, { href: wholeHref })
          .class("mb-3")
          .children(i18n.text("history.whole")),
        region,
      };
};
