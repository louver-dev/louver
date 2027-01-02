import type { TokenRowSchema } from "@louver/contracts/list/access/answer";
import type { AccessLimits } from "@louver/contracts/user/access-limits";
import { Button } from "@louver/ui/button";
import { Icon } from "@louver/ui/icon";
import { Table } from "@louver/ui/table";
import type { TableCell } from "@louver/ui/table";
import * as Arr from "effect/Array";
import * as Html from "effect/ui/html/Html";

import { limitsSummary } from "#dashboard/assistants/limits/limits-summary.ts";
import type { Subject } from "#dashboard/assistants/subject.ts";
import { limitsTexts } from "#dashboard/texts/areas/limits/limits-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** The button that changes what the assistant or the token `at` this id can do. */
export const LimitsButton = Html.ref("LimitsButton", "button");

/** What every table of assistants or tokens needs for its buttons and texts. */
export interface AccessButtons<M> {
  readonly i18n: Translator;
  readonly labelledBy: string;
  /** Somebody wants to remove it. */
  readonly onAsk: (subject: typeof Subject.Type) => M;
  /** Somebody wants to change its `limits`. */
  readonly onChange: (pressed: {
    readonly limits: AccessLimits;
    readonly subject: typeof Subject.Type;
  }) => M;
}

const limitsButton = <M>(
  html: Html.H<M>,
  options: {
    readonly access: Parameters<typeof limitsSummary>[1];
    readonly i18n: Translator;
    readonly onPress: M;
    readonly subject: typeof Subject.Type;
  }
) => {
  const { access, i18n, onPress, subject } = options;
  const summary = limitsSummary(i18n, access);
  const [rights, place] = summary;
  const title = limitsTexts(i18n).text("change", { name: subject.name });

  return Button(html, { onPress, variant: "quiet" })
    .ref(LimitsButton.at(subject.id))
    .class("-ms-3 justify-self-start text-start font-normal")
    .attrs({
      "aria-haspopup": "dialog",
      "aria-label": `${title}: ${Arr.join(summary, ", ")}`,
    })
    .children(
      html.span.children(
        html.span.class("block whitespace-nowrap").children(rights),
        place !== undefined &&
          html.span.class("block text-sm text-soft").children(place)
      ),
      Icon(html, "pencil")
    );
};

/** What can act for the user, each with a button that says what it can do and sends `onChange`, and one that asks to `remove` it. The access is the second column, before the `cells`. */
export const AccessTable = <M>(
  html: Html.H<M>,
  options: AccessButtons<M> & {
    readonly columns: readonly [title: string, ...cells: string[]];
    readonly remove: string;
    readonly rows: readonly (Pick<
      typeof TokenRowSchema.Type,
      "limits" | "reach"
    > & {
      readonly cells: readonly Extract<
        TableCell<M>,
        { readonly text: string }
      >[];
      readonly note: string;
      readonly subject: typeof Subject.Type;
      readonly title: string;
    })[];
  }
) => {
  const { columns, i18n, labelledBy, onAsk, onChange, remove, rows } = options;
  const [titleColumn, ...cellColumns] = columns;

  return Table(html, {
    labelledBy,
    actionColumn: remove,
    columns: [titleColumn, limitsTexts(i18n).text("access"), ...cellColumns],
    rows: Arr.map(rows, ({ cells, note, subject, title, ...access }) => ({
      action: Button(html, {
        isDanger: true,
        onPress: onAsk(subject),
        variant: "quiet",
      })
        .attr("aria-label", `${remove}: ${subject.name}`)
        .children(remove),
      cells: [
        {
          content: limitsButton(html, {
            access,
            i18n,
            subject,
            onPress: onChange({ limits: access.limits, subject }),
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
