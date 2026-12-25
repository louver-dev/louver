import type { AccessTokenSchema } from "@louver/contracts/user/access-token";
import { Button } from "@louver/ui/button";
import { Table } from "@louver/ui/table";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "../../texts/i18n.ts";
import { Subject } from "../removal/subject.ts";

/** The access tokens of the user, each with a button that asks to delete it. */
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
  const remove = i18n.text("tokens.delete");

  const expiry = (at: Date) => {
    const date = i18n.date(at);

    return at <= now
      ? { isProblem: true, text: i18n.text("tokens.expired", { date }) }
      : { text: date };
  };

  return Table(html, {
    labelledBy,
    actionColumn: remove,
    columns: [
      i18n.text("tokens.token"),
      i18n.text("tokens.createdAt"),
      i18n.text("tokens.expiresAt"),
    ],
    rows: Arr.map(items, (item) => ({
      action: Button(html, {
        isDanger: true,
        onPress: onAsk(Subject.Token({ id: item.id, name: item.name })),
        variant: "quiet",
      })
        .attr("aria-label", `${remove}: ${item.name}`)
        .children(remove),
      cells: [
        { text: i18n.date(item.createdAt) },
        Option.match(item.expiresAt, {
          onNone: () => ({ text: i18n.text("tokens.never") }),
          onSome: expiry,
        }),
      ],
      key: item.id,
      note: i18n.text("tokens.lastCharacters", {
        characters: item.lastCharacters,
      }),
      title: item.name,
    })),
  });
};
