import type { AssistantSchema } from "@louver/contracts/user/assistant";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { numberedNames } from "#dashboard/assistants/distinct-names.ts";
import { Subject } from "#dashboard/assistants/subject.ts";
import { assistantsTexts } from "#dashboard/texts/areas/assistants/assistants-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { AccessTable } from "./access-table.ts";

/** The connected assistants, each with what it can do and a button that asks to disconnect it. */
export const AssistantTable = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly items: readonly (typeof AssistantSchema.Type)[];
    readonly labelledBy: string;
    readonly now: Date;
    readonly onAsk: (subject: typeof Subject.Type) => M;
  }
) => {
  const { i18n, items, labelledBy, now, onAsk } = options;
  const texts = assistantsTexts(i18n);

  return AccessTable(html, {
    i18n,
    labelledBy,
    onAsk,
    columns: [
      texts.text("assistant"),
      texts.text("connectedAt"),
      texts.text("lastSeen"),
    ],
    remove: texts.text("disconnect"),
    rows: Arr.map(numberedNames(items), ({ item, label }) => ({
      cells: [
        { text: i18n.date(item.connectedAt) },
        { text: i18n.relativeTime(item.lastSeenAt, now) },
      ],
      limits: item.limits,
      note: item.website,
      subject: Subject.Assistant({ id: item.id, name: label }),
      title: label,
    })),
  });
};
