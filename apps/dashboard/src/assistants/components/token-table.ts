import type { TokenRowSchema } from "@louver/contracts/list/access/answer";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Struct from "effect/Struct";
import type * as Html from "effect/ui/html/Html";

import { distinctNames } from "#dashboard/assistants/distinct-names.ts";
import { Subject } from "#dashboard/assistants/subject.ts";
import { assistantsTexts } from "#dashboard/texts/areas/assistants/assistants-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { AccessTable } from "./access-table.ts";

/** The access tokens of the user, each with what it can do and a button that asks to delete it. */
export const TokenTable = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly items: readonly (typeof TokenRowSchema.Type)[];
    readonly labelledBy: string;
    readonly now: Date;
    readonly onAsk: (subject: typeof Subject.Type) => M;
  }
) => {
  const { i18n, items, labelledBy, now, onAsk } = options;
  const texts = assistantsTexts(i18n);

  const expiry = (at: Date) => {
    const date = i18n.date(at);

    return at <= now
      ? { isProblem: true, text: texts.text("tokens.expired", { date }) }
      : { text: date };
  };

  const named = distinctNames(
    items,
    ({ lastCharacters }) => `(…${lastCharacters})`
  );

  return AccessTable(html, {
    i18n,
    labelledBy,
    onAsk,
    columns: [
      texts.text("tokens.token"),
      texts.text("tokens.createdAt"),
      texts.text("tokens.expiresAt"),
    ],
    remove: texts.text("tokens.delete"),
    rows: Arr.map(named, ({ item, label }) => ({
      ...Struct.pick(item, ["limits", "reach"]),
      cells: [
        { text: i18n.date(item.createdAt) },
        Option.match(item.expiresAt, {
          onNone: () => ({ text: texts.text("tokens.never") }),
          onSome: expiry,
        }),
      ],
      note: texts.text("tokens.lastCharacters", {
        characters: item.lastCharacters,
      }),
      subject: Subject.Token({ id: item.id, name: label }),
      title: item.name,
    })),
  });
};
