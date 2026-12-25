import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { segmentsTexts } from "../../texts/areas/segments/segments-texts.ts";
import { FlagLinks } from "./flag-links.ts";
import type { FlagLinksOptions } from "./flag-links.ts";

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

/** The flags that use a segment in an environment. */
export const UsesPart = <M>(html: Html.H<M>, options: FlagLinksOptions) => {
  const { text } = segmentsTexts(options.i18n);

  return Arr.isReadonlyArrayEmpty(options.flags)
    ? html.p
        .class("max-w-[60ch] text-pretty text-soft")
        .children(text("uses.none"))
    : html.section
        .attr("aria-label", text("view.uses"))
        .children(
          html.p
            .class("mb-3 text-pretty text-soft")
            .children(text("uses.lead")),
          FlagLinks(html, options)
        );
};

/** What a change of the segment does right after the save: it changes who gets what from these flags, unless they are off. */
export const AffectedFlags = <M>(
  html: Html.H<M>,
  options: FlagLinksOptions
) => {
  const { environment, flags, i18n } = options;
  const { text } = segmentsTexts(i18n);

  const active = Arr.filter(flags, (flag) =>
    Arr.some(
      flag.environments,
      ({ environmentId, on }) => on && environmentId === environment.id
    )
  );

  return html.section
    .class("mt-4 border-t border-line pt-4")
    .children(
      html.p
        .class("text-pretty not-last:mb-2")
        .children(
          Arr.isReadonlyArrayEmpty(active)
            ? text("uses.activeNone")
            : text("uses.active", { count: active.length })
        ),
      Arr.isReadonlyArrayNonEmpty(active) &&
        FlagLinks(html, { ...options, flags: active })
    );
};
