import { Button } from "@louver/ui/button";
import { ErrorText } from "@louver/ui/error-text";
import type * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";
import type * as Renderer from "effect/ui/Renderer";

import type { Translator } from "#dashboard/texts/i18n.ts";

import { BusyStatus } from "./busy-status.ts";

/** The end of a list that has more: the button that loads it, and what became of the last press. */
export const MoreRow = <M>(
  html: Html.H<M>,
  options: {
    readonly buttonRef: Renderer.Ref<HTMLButtonElement>;
    /** Stands beside the button after a press that did not work. */
    readonly failed: string;
    readonly i18n: Translator;
    readonly more: string;
    readonly onBlur: M;
    readonly onFocus: M;
    readonly onPress: M;
    readonly state: Query.More<unknown>["_tag"];
  }
) => {
  const { buttonRef, i18n, onBlur, onFocus, onPress, state } = options;
  const hasFailed = state === "Failed";
  const isBusy = state === "Loading";

  return html.div.class("flex flex-wrap items-center gap-3").children(
    BusyStatus(html, { i18n, isBusy }),
    Button(html, {
      onPress,
      busy: isBusy,
      element: html.button
        .ref(buttonRef)
        .on("focus", onFocus)
        .on("blur", onBlur),
    }).children(hasFailed ? i18n.text("unavailable.retry") : options.more),
    ErrorText(html).children(hasFailed && options.failed)
  );
};
