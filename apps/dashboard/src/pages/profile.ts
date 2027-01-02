import { UserSchema } from "@louver/contracts/user/user";
import { Button } from "@louver/ui/button";
import { SegmentedControl } from "@louver/ui/segmented-control";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { languageNames } from "#dashboard/components/language-choice.ts";
import { PagePart } from "#dashboard/components/page-state/page-part.ts";
import { Page } from "#dashboard/components/page.ts";
import {
  Theme,
  ThemeMessage,
  ThemeSchema,
} from "#dashboard/components/theme/theme.ts";
import { ChangePassword } from "#dashboard/pages/profile/change-password.ts";
import { Rename } from "#dashboard/pages/profile/rename.ts";
import { profileTexts } from "#dashboard/texts/areas/profile/profile-texts.ts";
import { LanguageSchema, Texts, TextsMessage } from "#dashboard/texts/i18n.ts";
import { DownloadOwnData } from "#dashboard/users/data-download/download-own-data.ts";
import { TwoFactor } from "#dashboard/users/two-factor/two-factor.ts";

const Message = UiSchema.TaggedEnum({
  PickedLanguage: { language: LanguageSchema },
  PickedTheme: { theme: ThemeSchema },
  PressedSignOut: {},
});

const ProfileEvents = UiSchema.TaggedEnum({ PressedSignOut: {} });

/** The name, the password, the second factor, the look and the language of the signed-in user. `PressedSignOut` says that the user wants to sign out. */
export const ProfilePage = Html.component({
  events: ProfileEvents,
  message: Message,
  model: Schema.Struct({}),
  name: "ProfilePage",
  props: Schema.Struct({ user: UserSchema }),
  reads: { i18n: Texts, theme: Theme },
}).make({
  head: ({ reads }) => [Head.title(profileTexts(reads.i18n).text("title"))],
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
    const texts = profileTexts(i18n);

    return Page(html, {
      children: [
        PagePart(html, {
          children: [Rename(html, { props: { user } })],
          id: "profile-name",
          lead: texts.text("nameLead"),
          title: texts.text("nameTitle"),
        }),
        PagePart(html, {
          children: [ChangePassword(html, { props: { user } })],
          id: "profile-password",
          lead: texts.text("passwordLead"),
          title: texts.text("passwordTitle"),
        }),
        PagePart(html, {
          children: [TwoFactor(html, { props: { user } })],
          id: "profile-two-factor",
          lead: texts.text("twoFactor.lead"),
          title: texts.text("twoFactor.title"),
        }),
        PagePart(html, {
          children: [
            SegmentedControl(html, {
              items: Arr.map(["light", "dark", "system"] as const, (value) => ({
                value,
                label: texts.text(value),
              })),
              key: "theme",
              label: texts.text("themeTitle"),
              onPick: (picked) => Message.PickedTheme({ theme: picked }),
              value: theme,
            }),
          ],
          id: "profile-theme",
          title: texts.text("themeTitle"),
        }),
        PagePart(html, {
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
        PagePart(html, {
          children: [DownloadOwnData(html, { props: { user } })],
          id: "profile-data",
          lead: texts.text("data.lead"),
          title: texts.text("data.title"),
        }),
        PagePart(html, {
          children: [
            Button(html, { onPress: Message.PressedSignOut() }).children(
              i18n.text("account.signOut")
            ),
          ],
          id: "profile-sign-out",
          lead: texts.text("signOutLead"),
          title: i18n.text("account.signOut"),
        }),
      ],
      title: texts.text("title"),
    });
  },
});
