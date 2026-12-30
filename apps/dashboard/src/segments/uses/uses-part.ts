import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";

import { FlagLinks } from "./flag-links.ts";
import type { FlagLinksOptions } from "./flag-links.ts";
import type { KnownUsesSchema } from "./known-uses.ts";
import { UsesAnswer } from "./uses-answer.ts";

/** The flags whose rules use a segment in an environment. */
export const flagsUsing = (
  uses: (typeof SegmentOverviewSchema.Type)["uses"],
  { environment, flags }: Pick<FlagLinksOptions, "environment" | "flags">
) =>
  Arr.filter(flags, ({ id }) =>
    Arr.some(
      uses,
      ({ environmentId, flagId }) =>
        flagId === id && environmentId === environment.id
    )
  );

export interface UsesOptions extends FlagLinksOptions {
  readonly known: typeof KnownUsesSchema.Type;
}

/** The flags that use a segment in an environment. */
export const UsesPart = <M>(html: Html.H<M>, options: UsesOptions) => {
  const { flags, i18n, known } = options;
  const { text } = segmentsTexts(i18n);
  const isUsed = Arr.isReadonlyArrayNonEmpty(flags);

  return html.section
    .attr("aria-label", isUsed ? text("view.uses") : undefined)
    .children(
      html.div.class("max-w-[60ch] text-soft not-last:mb-3").children(
        UsesAnswer(html, {
          props: {
            answer: text(isUsed ? "uses.lead" : "uses.none"),
            known: known === "last" ? "all" : known,
          },
        })
      ),
      isUsed && FlagLinks(html, options)
    );
};

/** What a change of the segment does right after the save: it changes who gets what from these flags, unless they are off. */
export const AffectedFlags = <M>(html: Html.H<M>, options: UsesOptions) => {
  const { environment, flags, i18n, known } = options;
  const { text } = segmentsTexts(i18n);

  const active = Arr.filter(flags, (flag) =>
    Arr.some(
      flag.environments,
      ({ environmentId, on }) => on && environmentId === environment.id
    )
  );

  const isUsed = Arr.isReadonlyArrayNonEmpty(active);

  const answer = isUsed
    ? text("uses.active", { count: active.length })
    : text("uses.activeNone");

  return html.section
    .class("mt-4 border-t border-line pt-4")
    .children(
      html.div
        .class("not-last:mb-2")
        .children(UsesAnswer(html, { props: { answer, known } })),
      isUsed && FlagLinks(html, { ...options, flags: active })
    );
};
