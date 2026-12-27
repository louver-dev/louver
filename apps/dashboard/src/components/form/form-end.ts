import { Button } from "@louver/ui/button";
import type { Look } from "@louver/ui/button";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "../../texts/i18n.ts";
import { BusyStatus } from "./busy-status.ts";

/** The end of a form that stays on the page: what went wrong, the button that sends the form, and the news that it worked. */
export const FormEnd = <M>(
  html: Html.H<M>,
  options: Pick<Look, "variant"> & {
    readonly error?: string | undefined;
    readonly i18n: Translator;
    readonly isBusy: boolean;
    readonly submit: string;
    readonly success?: string | undefined;
  }
) => {
  const { error, i18n, isBusy, submit, success, variant } = options;

  return html.div
    .class("grid gap-4")
    .children(
      BusyStatus(html, { i18n, isBusy }),
      error !== undefined &&
        html.p.attr("role", "alert").class("text-danger").children(error),
      html.div
        .class("flex flex-wrap items-center gap-x-3 gap-y-1")
        .children(
          Button(html, { busy: isBusy, type: "submit", variant }).children(
            submit
          ),
          html.p.attr("role", "status").class("text-soft").children(success)
        )
    );
};
