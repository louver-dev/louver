import { Button } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import type * as Html from "effect/ui/html/Html";

import { Entrance } from "#dashboard/components/entrance/entrance.ts";
import { Notice } from "#dashboard/components/notice.ts";
import { FocusNext } from "#dashboard/components/page/focus-next.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** What a user who forgot the password entered, and whether Louver sends mails. */
export const AskedSchema = Schema.Struct({
  email: Schema.String,
  isMailed: Schema.Boolean,
});

/** The title of `AskedPage`. */
export const askedTitle = (
  i18n: Translator,
  { isMailed }: typeof AskedSchema.Type
) => i18n.text(isMailed ? "forgotten.sent" : "forgotten.askOwner");

/** Takes the place of the form after a user asked for a link. It says where the link is, or who can create one if Louver sends no mails. */
export const AskedPage = <M>(
  html: Html.H<M>,
  options: {
    readonly asked: typeof AskedSchema.Type;
    readonly i18n: Translator;
    readonly onBack: M;
  }
) => {
  const { asked, i18n, onBack } = options;
  const { email, isMailed } = asked;

  return Entrance(html, {
    children: [
      html.div
        .onMount(FocusNext())
        .attr("tabindex", "-1")
        .class("outline-none")
        .children(
          Notice(html, {
            action: [
              Button(html, { onPress: onBack }).children(
                i18n.text("linkExpired.toSignIn")
              ),
            ],
            lead: isMailed
              ? i18n.text("forgotten.sentLead", { email })
              : i18n.text("forgotten.askOwnerLead"),
            title: askedTitle(i18n, asked),
          })
        ),
    ],
    stage: "rest",
  });
};
