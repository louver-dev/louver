import type {
  AssistantRowSchema,
  TokenRowSchema,
} from "@louver/contracts/list/access/answer";
import { Button } from "@louver/ui/button";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { LimitedSchema } from "#dashboard/assistants/limits/last-saved.ts";
import { limitsSummary } from "#dashboard/assistants/limits/limits-summary.ts";
import { Subject } from "#dashboard/assistants/subject.ts";
import {
  NextRow,
  PagedRows,
} from "#dashboard/projects/components/paged-rows.ts";
import type {
  AccessKindSchema,
  ShownAccessSchema,
} from "#dashboard/projects/queries/project/list-access.ts";
import { assistantsTexts } from "#dashboard/texts/areas/assistants/assistants-texts.ts";
import { limitsTexts } from "#dashboard/texts/areas/limits/limits-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

interface Words {
  readonly i18n: Translator;
  readonly now: Date;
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

const columnsOf = (i18n: Translator, kind: typeof AccessKindSchema.Type) => {
  const { text } = assistantsTexts(i18n);
  const access = limitsTexts(i18n).text("access");

  return (
    kind === "assistants"
      ? [
          text("assistants.assistant"),
          access,
          text("assistants.connectedAt"),
          text("assistants.lastSeen"),
        ]
      : [
          text("tokens.token"),
          access,
          text("tokens.createdAt"),
          text("tokens.expiresAt"),
        ]
  ) satisfies readonly [string, ...string[]];
};

const assistantIn = (
  { i18n, now }: Words,
  row: typeof AssistantRowSchema.Type
) => ({
  cells: [
    { text: i18n.date(row.connectedAt) },
    { text: i18n.relativeTime(row.lastSeenAt, now) },
  ],
  note: row.website,
  subject: Subject.Assistant({ id: row.id, name: row.label }),
  title: row.label,
});

const expiryIn = ({ i18n, now }: Words, at: Date) => {
  const date = i18n.date(at);

  return at <= now
    ? {
        isProblem: true,
        text: assistantsTexts(i18n).text("tokens.expired", { date }),
      }
    : { text: date };
};

const tokenIn = (words: Words, row: typeof TokenRowSchema.Type) => {
  const { i18n } = words;
  const { text } = assistantsTexts(i18n);

  return {
    cells: [
      { text: i18n.date(row.createdAt) },
      Option.match(row.expiresAt, {
        onNone: () => ({ text: text("tokens.never") }),
        onSome: (at) => expiryIn(words, at),
      }),
    ],
    note: text("tokens.lastCharacters", { characters: row.lastCharacters }),
    subject: Subject.Token({ id: row.id, name: row.label }),
    title: row.name,
  };
};

/**
 * The assistants or the tokens of a user, each with a button that says what it can do and sends
 * `onChange`, and one that asks to remove it. The `page` has only the first rows, and the table asks
 * for more before a person sees the end of them.
 */
export const AccessTable = <M>(
  html: Html.H<M>,
  options: {
    /** Which of all rows in the table the focus goes to with `focusRow`. */
    readonly firstNew: number | undefined;
    readonly i18n: Translator;
    readonly kind: typeof AccessKindSchema.Type;
    readonly labelledBy: string;
    /** When the rows arrived. The times in the table are relative to it, so that the server and the browser render the same text. */
    readonly now: Date;
    /** Somebody wants to change the `limits` of a row. */
    readonly onChange: (pressed: typeof LimitedSchema.Type) => M;
    /** The focus has to go to the row at this place. */
    readonly onFocus: (place: number) => M;
    /** The table needs more rows. It can come several times. */
    readonly onMore: M;
    readonly onRemove: (subject: typeof Subject.Type) => M;
    readonly page: typeof ShownAccessSchema.Type;
  }
) => {
  const { firstNew, i18n, kind, labelledBy, onChange, onRemove, page } =
    options;

  const { question, rows } = page;
  const { text } = assistantsTexts(i18n);
  const remove = text(`${kind}.remove`);

  return html.div.class("@container kept-height").children(
    ...PagedRows(html, {
      labelledBy,
      actionColumn: remove,
      columns: columnsOf(i18n, kind),
      rows: Arr.map(rows, (row, place) => {
        const { cells, subject, ...named } =
          "website" in row ? assistantIn(options, row) : tokenIn(options, row);

        return {
          ...named,
          action: Button(html, {
            isDanger: true,
            onPress: onRemove(subject),
            variant: "quiet",
          })
            .attr("aria-label", `${remove}: ${subject.name}`)
            .children(remove),
          cells: [
            {
              content: limitsButton(html, {
                i18n,
                subject,
                access: row,
                onPress: onChange({ limits: row.limits, subject }),
              }),
            },
            ...cells,
          ],
          key: subject.id,
          nameRef: place === firstNew ? NextRow : undefined,
        };
      }),
      end: text(`${kind}.mostShown`, { rows: i18n.number(rows.length) }),
      more: text(`${kind}.more`),
      onFocus: options.onFocus,
      onMore: options.onMore,
      page: {
        ...page,
        question: { language: i18n.language, query: question.query },
      },
      rowLook: "text-[3.6875rem] @max-2xl:text-[8.4375rem]",
    })
  );
};
