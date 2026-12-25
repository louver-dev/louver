import { UserSchema } from "@louver/contracts/user/user";
import { Button } from "@louver/ui/button";
import { SegmentedControl } from "@louver/ui/segmented-control";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { languageNames } from "../components/language-choice.ts";
import { Page } from "../components/page.ts";
import { Theme, ThemeMessage, ThemeSchema } from "../components/theme/theme.ts";
import { LanguageSchema, Texts, TextsMessage } from "../texts/i18n.ts";
import { ChangePassword } from "./profile/change-password.ts";
import { ProfilePart } from "./profile/profile-part.ts";
import { Rename } from "./profile/rename.ts";

const Message = UiSchema.TaggedEnum({
  PickedLanguage: { language: LanguageSchema },
  PickedTheme: { theme: ThemeSchema },
  PressedSignOut: {},
});

const ProfileEvents = UiSchema.TaggedEnum({ PressedSignOut: {} });

/** The name, the password, the look and the language of the signed-in user. `PressedSignOut` says that the user wants to sign out. */
export const ProfilePage = Html.component({
  events: ProfileEvents,
  message: Message,
  model: Schema.Struct({}),
  name: "ProfilePage",
  props: Schema.Struct({ user: UserSchema }),
  reads: { i18n: Texts, theme: Theme },
}).make({
  head: ({ reads }) => [Head.title(reads.i18n.text("profile.title"))],
  init: () => ({}),
  update: {
    PickedLanguage: (state, { language }) =>
      state.send(Texts, TextsMessage.ChangedLanguage({ language })),
    PickedTheme: (state, { theme }) =>
      state.send(Theme, ThemeMessage.ChoseTheme({ theme })),
    PressedSignOut: (state) => state.emit(ProfileEvents.PressedSignOut()),
  },
  view: (html) => {
    const { i18n, theme } = html.reads;
    const { user } = html.props;

    return Page(html, {
      children: [
        ProfilePart(html, {
          children: [Rename(html, { props: { user } })],
          id: "profile-name",
          lead: i18n.text("profile.nameLead"),
          title: i18n.text("profile.nameTitle"),
        }),
        ProfilePart(html, {
          children: [ChangePassword(html, { props: { user } })],
          id: "profile-password",
          lead: i18n.text("profile.passwordLead"),
          title: i18n.text("profile.passwordTitle"),
        }),
        ProfilePart(html, {
          children: [
            SegmentedControl(html, {
              items: Arr.map(["light", "dark", "system"] as const, (value) => ({
                value,
                label: i18n.text(`profile.${value}`),
              })),
              key: "theme",
              label: i18n.text("profile.themeTitle"),
              onPick: (picked) => Message.PickedTheme({ theme: picked }),
              value: theme,
            }),
          ],
          id: "profile-theme",
          title: i18n.text("profile.themeTitle"),
        }),
        ProfilePart(html, {
          children: [
            SegmentedControl(html, {
              items: Arr.map(LanguageSchema.literals, (value) => ({
                value,
                label: languageNames[value],
                lang: value,
              })),
              key: "language",
              label: i18n.text("language.label"),
              onPick: (language) => Message.PickedLanguage({ language }),
              value: i18n.language,
            }),
          ],
          id: "profile-language",
          title: i18n.text("language.label"),
        }),
        ProfilePart(html, {
          children: [
            Button(html, { onPress: Message.PressedSignOut() }).children(
              i18n.text("account.signOut")
            ),
          ],
          id: "profile-sign-out",
          lead: i18n.text("profile.signOutLead"),
          title: i18n.text("account.signOut"),
        }),
      ],
      title: i18n.text("profile.title"),
    });
  },
});
