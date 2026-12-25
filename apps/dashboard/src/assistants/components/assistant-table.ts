import type { AssistantSchema } from "@louver/contracts/user/assistant";
import { Button } from "@louver/ui/button";
import { Table } from "@louver/ui/table";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "../../texts/i18n.ts";
import { numberedNames } from "../numbered-names.ts";
import { Subject } from "../removal/subject.ts";

/** The connected assistants, each with a button that asks to disconnect it. */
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
  const disconnect = i18n.text("assistants.disconnect");

  return Table(html, {
    labelledBy,
    actionColumn: disconnect,
    columns: [
      i18n.text("assistants.assistant"),
      i18n.text("assistants.connectedAt"),
      i18n.text("assistants.lastSeen"),
    ],
    rows: Arr.map(numberedNames(items), ({ item, label }) => ({
      action: Button(html, {
        isDanger: true,
        onPress: onAsk(Subject.Assistant({ id: item.id, name: label })),
        variant: "quiet",
      })
        .attr("aria-label", `${disconnect}: ${label}`)
        .children(disconnect),
      cells: [
        { text: i18n.date(item.connectedAt) },
        { text: i18n.relativeTime(item.lastSeenAt, now) },
      ],
      key: item.id,
      note: item.website,
      title: label,
    })),
  });
};
