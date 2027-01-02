import { subjectOf } from "@louver/contracts/audit/event";
import type { AuditSubject } from "@louver/contracts/audit/event";
import { Icon } from "@louver/ui/icon";
import type { IconName } from "@louver/ui/icon";
import { TextLink } from "@louver/ui/text-link";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";
import type * as View from "effect/ui/View";

import { FocusLinked } from "#dashboard/components/page/focus-next.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import type { AuditRecord } from "./directory.ts";

const icons = {
  accessToken: "assistant",
  assistant: "assistant",
  attribute: "settings",
  auditLog: "log",
  environment: "settings",
  flag: "flag",
  mail: "mail",
  member: "person",
  project: "settings",
  sdkKey: "settings",
  segment: "segment",
  signIn: "person",
  user: "users",
} satisfies Record<AuditSubject, IconName>;

/** One change: the time, which leads to this entry, and the `sentence` that says who changed what. */
export const EntryRow = <M, C extends View.Children<M>, R>(
  html: Html.H<M>,
  options: {
    /** Stands behind the sentence. */
    readonly action: View.Content<M, R> | undefined;
    readonly entry: AuditRecord;
    /** Leads to this entry. */
    readonly href: string;
    readonly i18n: Translator;
    /** Whether the address of the page leads to this entry. */
    readonly isLinked: boolean;
    /** For the entry that gets the focus. */
    readonly ref: Renderer.Ref<HTMLLIElement> | undefined;
    readonly sentence: C;
  }
) => {
  const { action, entry, href, i18n, isLinked, ref, sentence } = options;
  const { createdAt, event, id } = entry;
  const at = i18n.dateTime(createdAt);
  const sentenceId = `entry-${id}`;

  const row = ref === undefined ? html.li : html.li.ref(ref);

  return (isLinked ? row.onMount(FocusLinked()) : row)
    .key(id)
    .attr("tabindex", "-1")
    .class(
      "flex scroll-mt-40 gap-3 border-b border-line px-6 py-2 focus-visible:-outline-offset-2 max-tablet:px-4 pointer-coarse:py-3",
      isLinked && "bg-press"
    )
    .children(
      html.time
        .attrs({ datetime: createdAt.toISOString(), title: at })
        .class("w-17 flex-none text-soft tabular-nums")
        .children(
          TextLink(html, { href })
            .attrs({
              "aria-current": isLinked ? "true" : undefined,
              "aria-describedby": sentenceId,
            })
            .class("pointer-fine:not-hover:decoration-transparent")
            .children(
              html.span
                .attr("aria-hidden", "true")
                .children(i18n.time(createdAt)),
              html.span.class("sr-only").children(at)
            )
        ),
      html.span
        .class("grid h-lh flex-none place-items-center text-soft")
        .children(Icon(html, icons[subjectOf(event)])),
      html.div
        .class("flex min-w-0 flex-wrap gap-x-2 text-pretty")
        .children(
          html.p.attr("id", sentenceId).class("min-w-0").children(sentence),
          action
        )
    );
};
