import { Button } from "@louver/ui/button";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";

import { BusyStatus } from "../../components/form/busy-status.ts";
import type { Translator } from "../../texts/i18n.ts";

/** The button that loads older versions, with what became of the last press. */
export const OlderVersions = <M>(
  html: Html.H<M>,
  options: {
    readonly buttonRef: Renderer.Ref<HTMLButtonElement>;
    readonly hasFailed: boolean;
    readonly i18n: Translator;
    readonly isBusy: boolean;
    readonly onBlur: M;
    readonly onFocus: M;
    readonly onPress: M;
  }
) => {
  const { buttonRef, hasFailed, i18n, isBusy } = options;
  const { onBlur, onFocus, onPress } = options;

  return html.div.class("mt-4 flex flex-wrap items-center gap-3").children(
    BusyStatus(html, { i18n, isBusy }),
    Button(html, {
      onPress,
      busy: isBusy,
      element: html.button
        .ref(buttonRef)
        .on("focus", onFocus)
        .on("blur", onBlur),
    }).children(i18n.text("history.more")),
    hasFailed &&
      html.p
        .attr("role", "alert")
        .class("text-danger")
        .children(i18n.text("history.failed"))
  );
};
