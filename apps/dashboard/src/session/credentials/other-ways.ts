import { Button } from "@louver/ui/button";
import type * as Html from "effect/ui/html/Html";

import { signInCodeTexts } from "#dashboard/texts/areas/sign-in-code/sign-in-code-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import type { Step } from "./fields.ts";
import { CredentialsMessage } from "./messages.ts";

/** What stands below the form for people who cannot fill it in. */
export const OtherWays = (
  html: Html.H<typeof CredentialsMessage.Type>,
  options: {
    readonly i18n: Translator;
    readonly isBusy: boolean;
    readonly step: Step;
  }
) => {
  const { i18n, isBusy, step } = options;
  const texts = signInCodeTexts(i18n);

  const go = (next: Step, text: string) =>
    Button(html, {
      busy: isBusy,
      onPress: CredentialsMessage.WentToStep({ step: next }),
      variant: "quiet",
    }).children(text);

  const help = (text: string) =>
    html.p.class("mt-6 text-pretty text-soft").children(text);

  const buttons = (next: Step, text: string) =>
    html.div
      .class("-ms-3 mt-4 flex flex-wrap gap-1")
      .children(go(next, text), go("sign-in", texts.text("back")));

  return {
    "app-code": [buttons("backup-code", texts.text("useBackup"))],
    "backup-code": [
      buttons("app-code", texts.text("useApp")),
      help(texts.text("lostBoth")),
    ],
    forgotten: [
      html.div.class("-ms-3 mt-4").children(go("sign-in", texts.text("back"))),
    ],
    password: [],
    setup: [],
    "sign-in": [
      html.div
        .class("-ms-3 mt-4")
        .children(go("forgotten", i18n.text("forgotten.title"))),
    ],
  }[step];
};
