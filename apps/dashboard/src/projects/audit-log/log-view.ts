import { Button } from "@louver/ui/button";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";

import { MoreRow } from "#dashboard/components/form/more-row.ts";
import { Empty } from "#dashboard/components/placeholder/empty.ts";
import { isLogFiltered } from "#dashboard/domain/log-search.ts";
import type { LogSearch } from "#dashboard/domain/log-search.ts";
import { auditLogTexts } from "#dashboard/texts/areas/audit-log/audit-log-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { daysOf } from "./days.ts";
import type { AuditRecord, Directory } from "./directory.ts";
import { EntryRow } from "./entry-row.ts";
import type { moreOf } from "./loaded-entries.ts";
import { sentenceOf } from "./sentence.ts";

/** What stands in place of the log when it has no entry. A filter without a hit offers `onReset`. */
export const NoEntries = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly onReset: M;
    readonly search: LogSearch;
  }
) => {
  const { i18n, onReset, search } = options;
  const texts = auditLogTexts(i18n);

  const isFiltered = isLogFiltered(search);
  const key = isFiltered ? "noHits" : "empty";

  return Empty(html, {
    action: [
      isFiltered &&
        Button(html, { onPress: onReset }).children(texts.text("noHits.reset")),
    ],
    lead: texts.text(`${key}.lead`),
    title: texts.text(`${key}.title`),
  });
};

/** The start of the log: how many entries show, and the button for `newer` ones that wait. The button lies over the day, so nothing moves when it comes. */
export const LogStart = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly newer: number;
    readonly onNewer: M;
    readonly shown: number;
  }
) => {
  const { i18n, newer, onNewer, shown } = options;
  const texts = auditLogTexts(i18n);

  return [
    html.p
      .attr("role", "status")
      .class("sr-only")
      .children(texts.text("shown", { count: shown })),
    newer > 0 &&
      html.div
        .class(
          "top-[calc(3.75rem+var(--bar))] z-2 flex h-0 justify-end px-6 max-tablet:top-15 max-tablet:px-4 [@media(min-height:35.0625rem)]:sticky"
        )
        .children(
          Button(html, { onPress: onNewer })
            .class("mt-0.5 h-8 pointer-coarse:-mt-1")
            .attr("aria-label", texts.text("newer", { count: newer }))
            .children(
              html.span
                .class("max-tablet:hidden")
                .children(texts.text("newer", { count: newer })),
              html.span
                .class("tablet:hidden")
                .children(texts.text("newerShort", { count: newer }))
            )
        ),
  ];
};

/** The entries in groups by day, with the sentence for each. */
export const EntryDays = <M>(
  html: Html.H<M>,
  options: {
    readonly directory: Directory;
    readonly entries: readonly AuditRecord[];
    readonly i18n: Translator;
    readonly isOwner: boolean;
    /** The entry that gets the focus. */
    readonly marked: Option.Option<AuditRecord["id"]>;
    readonly markedRef: Renderer.Ref<HTMLLIElement>;
    readonly now: Date;
    readonly scope: LogSearch["scope"];
  }
) => {
  const { directory, entries, i18n, isOwner, marked, markedRef, now, scope } =
    options;

  const rowOf = (entry: AuditRecord) =>
    EntryRow(html, {
      entry,
      i18n,
      mark: Option.contains(marked, entry.id) ? markedRef : undefined,
      sentence: sentenceOf(html, { directory, entry, i18n, isOwner, scope }),
    });

  return Arr.map(
    daysOf(entries, { i18n, now }),
    ({ day, entries: ofDay, title }) =>
      html.section
        .key(day)
        .children(
          html.h2
            .class(
              "top-[calc(3.75rem+var(--bar))] z-1 border-y border-line bg-sunk px-6 leading-8.5 font-bold max-tablet:top-15 max-tablet:px-4 [@media(min-height:35.0625rem)]:sticky"
            )
            .children(title),
          html.ol.children(Arr.map(ofDay, (entry) => rowOf(entry)))
        )
  );
};

/** The end of the log: the button for older entries, or that there are no more. */
export const LogEnd = <M>(
  html: Html.H<M>,
  options: {
    readonly endRef: Renderer.Ref<HTMLParagraphElement>;
    readonly i18n: Translator;
    readonly isFiltered: boolean;
    readonly more: ReturnType<typeof moreOf>;
    readonly moreRef: Renderer.Ref<HTMLButtonElement>;
    readonly onBlur: M;
    readonly onFocus: M;
    readonly onMore: M;
  }
) => {
  const { endRef, i18n, isFiltered, more, moreRef } = options;
  const texts = auditLogTexts(i18n);

  if (more === "End") {
    return html.p
      .ref(endRef)
      .attr("tabindex", "-1")
      .class("px-6 py-4 text-soft outline-none max-tablet:px-4")
      .children(texts.text(isFiltered ? "allHits" : "allEntries"));
  }

  return MoreRow(html, {
    i18n,
    buttonRef: moreRef,
    failed: texts.text("failed"),
    more: texts.text("more"),
    onBlur: options.onBlur,
    onFocus: options.onFocus,
    onPress: options.onMore,
    state: more,
  }).class("px-6 py-4 max-tablet:px-4");
};
