import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { StepsFrame } from "#dashboard/flags/rules/steps-frame.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** The panel that says who belongs to a segment, and in which order Louver looks at the `rows`. */
export const MembersFrame = <M, R extends View.Children<M>>(
  html: Html.H<M>,
  options: { readonly i18n: Translator; readonly rows: R }
) => {
  const { i18n, rows } = options;
  const { text } = segmentsTexts(i18n);

  return StepsFrame(html, {
    i18n,
    rows,
    foot: [],
    gets: text("members.status"),
    label: text("view.members"),
    lead: text("members.lead"),
    sign: [],
    title: text("members.title"),
  });
};
