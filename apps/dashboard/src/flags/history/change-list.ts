import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { changeWords } from "#dashboard/flags/change-words.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** Changes to a configuration, one below the other. What no longer counts is struck through. */
export const ChangeList = <M>(
  html: Html.H<M>,
  options: {
    readonly changes: readonly ReturnType<typeof changeWords>[];
    readonly i18n: Translator;
  }
) => {
  const { changes, i18n } = options;

  const named = (name: "history.from" | "history.to", text: string) => [
    html.span.class("sr-only").children(`${i18n.text(name)} `),
    html.bdi.children(text),
  ];

  return html.ul.class("grid gap-2").children(
    Arr.map(changes, ({ after, before, note, title }, index) =>
      html.li.key(`${index}`).children(
        html.span.class("block font-semibold").children(title),
        Option.match(before, {
          onNone: () => false,
          onSome: (text) =>
            html.del
              .class("me-2 text-pretty text-soft decoration-mark wrap-anywhere")
              .children(named("history.from", text)),
        }),
        Option.match(after, {
          onNone: () => false,
          onSome: (text) =>
            html.span
              .class("text-pretty wrap-anywhere")
              .children(named("history.to", text)),
        }),
        Option.match(note, {
          onNone: () => false,
          onSome: (text) =>
            html.p
              .class("mt-0.5 text-sm text-pretty text-soft wrap-anywhere")
              .children(text),
        })
      )
    )
  );
};
