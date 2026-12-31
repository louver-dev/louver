import { subjectOf } from "@louver/contracts/audit/event";
import type { AuditSubject } from "@louver/contracts/audit/event";
import { Icon } from "@louver/ui/icon";
import type { IconName } from "@louver/ui/icon";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";
import type * as View from "effect/ui/View";

import type { Translator } from "#dashboard/texts/i18n.ts";

import type { AuditRecord } from "./directory.ts";

const icons = {
  accessToken: "assistant",
  assistant: "assistant",
  environment: "settings",
  flag: "flag",
  member: "person",
  project: "settings",
  sdkKey: "settings",
  segment: "segment",
  user: "users",
} satisfies Record<AuditSubject, IconName>;

/** One change: the time, and the `sentence` that says who changed what. */
export const EntryRow = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: {
    readonly entry: AuditRecord;
    readonly i18n: Translator;
    /** For the entry that gets the focus. */
    readonly mark: Renderer.Ref<HTMLLIElement> | undefined;
    readonly sentence: C;
  }
) => {
  const { entry, i18n, mark, sentence } = options;
  const { createdAt, event, id } = entry;
  const at = i18n.dateTime(createdAt);

  return (mark === undefined ? html.li : html.li.ref(mark))
    .key(id)
    .attr("tabindex", "-1")
    .class(
      "flex gap-3 border-b border-line px-6 py-2 focus-visible:-outline-offset-2 max-tablet:px-4"
    )
    .children(
      html.time
        .attrs({ datetime: createdAt.toISOString(), title: at })
        .class("w-17 flex-none text-soft tabular-nums")
        .children(
          html.span.attr("aria-hidden", "true").children(i18n.time(createdAt)),
          html.span.class("sr-only").children(at)
        ),
      html.span
        .class("grid h-lh flex-none place-items-center text-soft")
        .children(Icon(html, icons[subjectOf(event)])),
      html.p.class("min-w-0 text-pretty").children(sentence)
    );
};
