import type { FlagRevisionSchema } from "@louver/contracts/flag/config";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { Button } from "@louver/ui/button";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";

import type { WithVariants } from "../../domain/variants.ts";
import { changesBetween } from "../../flag-config/config-changes.ts";
import type { Translator } from "../../texts/i18n.ts";
import { changeWords } from "../change-words.ts";
import { ChangeList } from "./change-list.ts";

export interface RevisionEntryOptions<M> {
  /** The configuration before this one. */
  readonly before: FlagConfig;
  readonly flag: WithVariants;
  readonly i18n: Translator;
  readonly isCurrent: boolean;
  /** Puts this configuration into the draft. Without it there is no button. */
  readonly onRestore: M | undefined;
  readonly personOf: (userId: string | null) => string;
  readonly revision: typeof FlagRevisionSchema.Type;
  readonly segmentName: (key: string) => string;
  readonly titleRef: Renderer.Ref<HTMLHeadingElement> | undefined;
}

/** One saved configuration: when, by whom, and what it changed. */
export const RevisionEntry = <M>(
  html: Html.H<M>,
  options: RevisionEntryOptions<M>
) => {
  const { before, i18n, isCurrent, onRestore, personOf, revision } = options;

  const { actorId, config, createdAt, revision: number } = revision;
  const changes = changesBetween(before, config);

  const title =
    options.titleRef === undefined ? html.h3 : html.h3.ref(options.titleRef);

  return html.li
    .key(`${number}`)
    .class(
      "grid grid-cols-[10.5rem_minmax(0,1fr)] gap-x-5 gap-y-2 border-b border-line py-3.5 max-tablet:grid-cols-1"
    )
    .children(
      html.div.class("text-sm text-soft").children(
        title
          .attr("tabindex", "-1")
          .class("text-base font-semibold text-ink outline-none")
          .children(i18n.text("history.revision", { revision: `${number}` })),
        html.time
          .attr("datetime", createdAt.toISOString())
          .class("block")
          .children(i18n.dateTime(createdAt)),
        actorId !== null &&
          html.span
            .class("block wrap-anywhere")
            .children(
              i18n.rich(
                "history.by",
                { person: (name) => html.bdi.children(name) },
                { person: personOf(actorId) }
              )
            ),
        isCurrent &&
          html.span
            .class("mt-1 block font-semibold text-ink")
            .children(i18n.text("history.current"))
      ),
      html.div.children(
        number === 1 &&
          html.p.class("mb-2 text-soft").children(i18n.text("history.first")),
        number > 1 &&
          Arr.isReadonlyArrayEmpty(changes) &&
          html.p.class("text-soft").children(i18n.text("history.same")),
        ChangeList(html, {
          changes: Arr.map(changes, (change) => changeWords(change, options)),
          i18n,
        }),
        onRestore !== undefined &&
          html.div
            .class("-ms-3 mt-1.5")
            .children(
              Button(html, { onPress: onRestore, variant: "quiet" }).children(
                i18n.text("history.restore", { revision: `${number}` })
              )
            )
      )
    );
};
