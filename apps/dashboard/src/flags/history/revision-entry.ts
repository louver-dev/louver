import type { FlagRevisionSchema } from "@louver/contracts/flag/config";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { Button } from "@louver/ui/button";
import { TextLink } from "@louver/ui/text-link";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";

import { FocusLinked } from "#dashboard/components/page/focus-next.ts";
import { changesBetween } from "#dashboard/flag-config/config-changes.ts";
import { changeWords } from "#dashboard/flags/change-words.ts";
import type { ChangeWordsOptions } from "#dashboard/flags/change-words.ts";
import { savedBy } from "#dashboard/flags/queries/list-revisions.ts";
import { nameOf } from "#dashboard/projects/name-of.ts";

import { ChangeList } from "./change-list.ts";

export interface RevisionEntryOptions<M> extends ChangeWordsOptions {
  /** The configuration before this one. */
  readonly before: FlagConfig;
  /** Whether the configuration before this one had a key that somebody deleted everywhere. */
  readonly hadKey: boolean;
  /** Leads to this entry. */
  readonly href: string;
  readonly isCurrent: boolean;
  /** Whether the address of the page leads to this entry. */
  readonly isLinked: boolean;
  /** Puts this configuration into the draft. Without it there is no button. */
  readonly onRestore: M | undefined;
  readonly revision: typeof FlagRevisionSchema.Type;
  readonly titleRef: Renderer.Ref<HTMLHeadingElement> | undefined;
}

const headingOf = <M>(
  html: Html.H<M>,
  { isLinked, titleRef }: Pick<RevisionEntryOptions<M>, "isLinked" | "titleRef">
) => {
  const heading = titleRef === undefined ? html.h3 : html.h3.ref(titleRef);

  return isLinked ? heading.onMount(FocusLinked()) : heading;
};

const withoutChange = <M>({
  hadKey,
  i18n,
  revision: { keyDeletedAt, revision },
}: Pick<RevisionEntryOptions<M>, "hadKey" | "i18n" | "revision">) =>
  revision > 1 &&
  keyDeletedAt === null &&
  i18n.text(hadKey ? "history.sameWithoutKey" : "history.same");

/** One saved configuration: when, by whom, and what it changed. */
export const RevisionEntry = <M>(
  html: Html.H<M>,
  options: RevisionEntryOptions<M>
) => {
  const { before, href, i18n, isCurrent, isLinked } = options;
  const { onRestore, revision } = options;

  const {
    actorId,
    config,
    createdAt,
    keyDeletedAt,
    revision: number,
  } = revision;

  const changes = changesBetween(before, config);
  const personOf = nameOf(savedBy([revision]), i18n);

  const same = Arr.isReadonlyArrayEmpty(changes) && withoutChange(options);
  const title = headingOf(html, options);

  return html.li
    .key(`${number}`)
    .class(
      "grid grid-cols-[10.5rem_minmax(0,1fr)] gap-x-5 gap-y-2 border-b border-line py-3.5 max-tablet:grid-cols-1",
      isLinked && "-mx-3 rounded-md bg-sunk px-3"
    )
    .children(
      html.div.class("text-sm text-soft").children(
        title
          .attr("tabindex", "-1")
          .class(
            "scroll-mt-20 scroll-mb-40 text-base font-semibold text-ink outline-none"
          )
          .children(
            TextLink(html, { href })
              .attr("aria-current", isLinked ? "true" : undefined)
              .children(
                i18n.text("history.revision", { revision: `${number}` })
              )
          ),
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
        ChangeList(html, {
          changes: Arr.map(changes, (change) => changeWords(change, options)),
          i18n,
        }),
        same !== false && html.p.class("text-soft").children(same),
        keyDeletedAt !== null &&
          html.p
            .class("text-soft")
            .children(
              i18n.text("history.keyDeleted", { day: i18n.date(keyDeletedAt) })
            ),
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
