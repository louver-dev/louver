import type * as Html from "effect/ui/html/Html";

import type { Translator } from "#dashboard/texts/i18n.ts";

/** Says at the lower edge of the window that the data on the page may be old, while Louver connects again. */
export const ConnectionNotice = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly isLost: boolean;
    /** What the page cannot do meanwhile. Without it, the notice says that the data may be old. */
    readonly text?: string | undefined;
  }
) =>
  html.div
    .attr("role", "status")
    .class(
      "pointer-events-none fixed inset-x-4 bottom-5 z-2 flex justify-center"
    )
    .children(
      options.isLost &&
        html.p
          .class(
            "rounded-lg [anchor-name:--connection-notice] bg-primary px-3.5 transition-opacity delay-1000 duration-200 starting:opacity-0 py-2 text-pretty text-on-primary shadow-lg"
          )
          .children(options.text ?? options.i18n.text("connection.lost"))
    );
