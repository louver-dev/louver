import { LinkButton } from "@louver/ui/button";
import * as Fn from "effect/Function";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { Entrance } from "#dashboard/components/entrance/entrance.ts";
import { Notice } from "#dashboard/components/notice.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { CredentialsPage } from "#dashboard/session/credentials/credentials-page.ts";
import { AtRightAddress } from "#dashboard/session/right-address.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Message = UiSchema.TaggedEnum({ LostLink: {}, SavedPassword: {} });

/** Sets the first or a new password. The token of the link comes after the `#` of the address, so no server and no log sees it. */
export const SetPasswordPage = Html.component({
  message: Message,
  model: Schema.Struct({ isLinkLost: Schema.Boolean }),
  name: "SetPasswordPage",
  reads: { i18n: Texts },
}).make({
  head: ({ model, reads }) =>
    model.isLinkLost ? [Head.title(reads.i18n.text("linkExpired.title"))] : [],
  init: () => ({ isLinkLost: false }),
  update: {
    LostLink: (state) => state.evolve({ isLinkLost: true }),
    SavedPassword: (state) =>
      state.run(
        Router.replace(
          AppRoute,
          AppRoute.SignIn({ search: { notice: "password-saved" } })
        ).pipe(Command.asNoop)
      ),
  },
  view: (html, { isLinkLost }) => {
    const { i18n } = html.reads;

    return isLinkLost
      ? Entrance(html, {
          children: [
            Notice(html, {
              action: [
                LinkButton(html, { href: AppRoute.SignIn.href() }).children(
                  i18n.text("linkExpired.toSignIn")
                ),
              ],
              lead: i18n.text("linkExpired.lead"),
              title: i18n.text("linkExpired.title"),
            }),
          ],
          stage: "closed",
        })
      : AtRightAddress(html, {
          slots: {
            page: CredentialsPage(html, {
              onEmit: {
                AdmittedUser: Fn.constUndefined,
                AskedForLink: Fn.constUndefined,
                FinishedOpening: Fn.constUndefined,
                LostLink: () => Message.LostLink(),
                ReturnedToAssistant: Fn.constUndefined,
                SavedPassword: () => Message.SavedPassword(),
              },
              props: { purpose: "password" },
            }),
          },
        });
  },
});
