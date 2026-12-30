import type { AccessLimitsSchema } from "@louver/contracts/user/access-limits";
import { Button } from "@louver/ui/button";
import { Table } from "@louver/ui/table";
import type { TableCell } from "@louver/ui/table";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { ChangeLimits } from "#dashboard/assistants/limits/change-limits.ts";
import type { Subject } from "#dashboard/assistants/subject.ts";
import { limitsTexts } from "#dashboard/texts/areas/limits/limits-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** What can act for the user, each with what it can do and a button that asks to `remove` it. The access is the second column, before the `cells`. */
export const AccessTable = <M>(
  html: Html.H<M>,
  options: {
    readonly columns: readonly [title: string, ...cells: string[]];
    readonly i18n: Translator;
    readonly labelledBy: string;
    readonly onAsk: (subject: typeof Subject.Type) => M;
    readonly remove: string;
    readonly rows: readonly {
      readonly cells: readonly Extract<
        TableCell<M>,
        { readonly text: string }
      >[];
      readonly limits: typeof AccessLimitsSchema.Type;
      readonly note: string;
      readonly subject: typeof Subject.Type;
      readonly title: string;
    }[];
  }
) => {
  const { columns, i18n, labelledBy, onAsk, remove, rows } = options;
  const [titleColumn, ...cellColumns] = columns;

  return Table(html, {
    labelledBy,
    actionColumn: remove,
    columns: [titleColumn, limitsTexts(i18n).text("access"), ...cellColumns],
    rows: Arr.map(rows, ({ cells, limits, note, subject, title }) => ({
      action: Button(html, {
        isDanger: true,
        onPress: onAsk(subject),
        variant: "quiet",
      })
        .attr("aria-label", `${remove}: ${subject.name}`)
        .children(remove),
      cells: [
        {
          content: ChangeLimits(html, {
            key: subject.id,
            props: { limits, subject },
          }),
        },
        ...cells,
      ],
      key: subject.id,
      note,
      title,
    })),
  });
};
