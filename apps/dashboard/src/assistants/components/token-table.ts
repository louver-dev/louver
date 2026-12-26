import type { AccessTokenSchema } from "@louver/contracts/user/access-token";
import { Button } from "@louver/ui/button";
import { Table } from "@louver/ui/table";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import { assistantsTexts } from "../../texts/areas/assistants/assistants-texts.ts";
import { limitsTexts } from "../../texts/areas/limits/limits-texts.ts";
import type { Translator } from "../../texts/i18n.ts";
import { distinctNames } from "../distinct-names.ts";
import { ChangeLimits } from "../limits/change-limits.ts";
import { Subject } from "../subject.ts";

/** The access tokens of the user, each with what it can do and a button that asks to delete it. */
export const TokenTable = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly items: readonly (typeof AccessTokenSchema.Type)[];
    readonly labelledBy: string;
    readonly now: Date;
    readonly onAsk: (subject: typeof Subject.Type) => M;
  }
) => {
  const { i18n, items, labelledBy, now, onAsk } = options;
  const texts = assistantsTexts(i18n);
  const remove = texts.text("tokens.delete");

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

  return Table(html, {
    labelledBy,
    actionColumn: remove,
    columns: [
      texts.text("tokens.token"),
      limitsTexts(i18n).text("access"),
      texts.text("tokens.createdAt"),
      texts.text("tokens.expiresAt"),
    ],
    rows: Arr.map(named, ({ item, label }) => {
      const subject = Subject.Token({ id: item.id, name: label });

      return {
        action: Button(html, {
          isDanger: true,
          onPress: onAsk(subject),
          variant: "quiet",
        })
          .attr("aria-label", `${remove}: ${label}`)
          .children(remove),
        cells: [
          {
            content: ChangeLimits(html, {
              key: item.id,
              props: { limits: item.limits, subject },
            }),
          },
          { text: i18n.date(item.createdAt) },
          Option.match(item.expiresAt, {
            onNone: () => ({ text: texts.text("tokens.never") }),
            onSome: expiry,
          }),
        ],
        key: item.id,
        note: texts.text("tokens.lastCharacters", {
          characters: item.lastCharacters,
        }),
        title: item.name,
      };
    }),
  });
};
