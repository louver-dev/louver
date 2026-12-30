import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "#dashboard/texts/i18n.ts";

/** Says what somebody else saved while the form was open, and which of it the form would replace. */
export const OthersNote = <M>(
  html: Html.H<M>,
  options: {
    /** What the person changed too, with the text that is saved now if the note can show it. */
    readonly contested: readonly {
      readonly label: string;
      readonly now: Option.Option<string>;
    }[];
    readonly i18n: Translator;
  }
) => {
  const { contested, i18n } = options;

  return html.div
    .class("rounded-md border border-line bg-sunk px-3 py-2.5 text-pretty")
    .children(
      html.p.children(
        i18n.text(
          Arr.isReadonlyArrayEmpty(contested)
            ? "details.updated"
            : "details.contested"
        )
      ),
      Arr.isReadonlyArrayNonEmpty(contested) &&
        html.ul.class("mt-1 list-disc ps-5").children(
          Arr.map(contested, ({ label, now }) =>
            html.li
              .key(label)
              .class("wrap-anywhere")
              .children(
                label,
                Option.isSome(now) &&
                  html.span.class("text-soft").children(
                    ", ",
                    html.bdi.children(
                      i18n.text("details.contestedNow", {
                        value: Str.isEmpty(now.value)
                          ? i18n.text("details.empty")
                          : now.value,
                      })
                    )
                  )
              )
          )
        )
    );
};
