import type { Flag } from "@louver/contracts/flag/serving";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "#dashboard/texts/i18n.ts";

/** The details of a flag that are the same in every environment. */
export const FlagFacts = <M>(
  html: Html.H<M>,
  options: {
    readonly flag: Flag;
    readonly i18n: Translator;
    readonly personOf: (userId: string | null) => string;
  }
) => {
  const { flag, i18n, personOf } = options;

  const facts = [
    {
      name: i18n.text("flags.column.maintainer"),
      value:
        flag.maintainerId === null
          ? i18n.text("flag.facts.nobody")
          : personOf(flag.maintainerId),
    },
    ...(Arr.isReadonlyArrayEmpty(flag.tags)
      ? []
      : [
          {
            name: i18n.text("flag.facts.tags"),
            value: Arr.join(flag.tags, ", "),
          },
        ]),
    {
      name: i18n.text("flag.facts.readBy"),
      value: i18n.text(
        flag.clientSide ? "flag.facts.browsers" : "flag.facts.servers"
      ),
    },
    {
      name: i18n.text("flag.facts.created"),
      value: i18n.date(flag.createdAt),
    },
  ];

  return html.section
    .attr("aria-label", i18n.text("flag.facts.label"))
    .children(
      html.dl
        .class("grid gap-1.5 text-sm")
        .children(
          Arr.map(facts, ({ name, value }) =>
            html.div
              .key(name)
              .class("flex justify-between gap-3")
              .children(
                html.dt.class("flex-none text-soft").children(name),
                html.dd.class("min-w-0 text-end wrap-anywhere").children(value)
              )
          )
        )
    );
};
