import type { AssistantSchema } from "@louver/contracts/user/assistant";
import { Button } from "@louver/ui/button";
import { Table } from "@louver/ui/table";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { assistantsTexts } from "../../texts/areas/assistants/assistants-texts.ts";
import { limitsTexts } from "../../texts/areas/limits/limits-texts.ts";
import type { Translator } from "../../texts/i18n.ts";
import { numberedNames } from "../distinct-names.ts";
import { ChangeLimits } from "../limits/change-limits.ts";
import { Subject } from "../subject.ts";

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
  const disconnect = texts.text("disconnect");

  return Table(html, {
    labelledBy,
    actionColumn: disconnect,
    columns: [
      texts.text("assistant"),
      limitsTexts(i18n).text("access"),
      texts.text("connectedAt"),
      texts.text("lastSeen"),
    ],
    rows: Arr.map(numberedNames(items), ({ item, label }) => {
      const subject = Subject.Assistant({ id: item.id, name: label });

      return {
        action: Button(html, {
          isDanger: true,
          onPress: onAsk(subject),
          variant: "quiet",
        })
          .attr("aria-label", `${disconnect}: ${label}`)
          .children(disconnect),
        cells: [
          {
            content: ChangeLimits(html, {
              key: item.id,
              props: { limits: item.limits, subject },
            }),
          },
          { text: i18n.date(item.connectedAt) },
          { text: i18n.relativeTime(item.lastSeenAt, now) },
        ],
        key: item.id,
        note: item.website,
        title: label,
      };
    }),
  });
};
