import { PasswordLinkSchema } from "@louver/contracts/user/credentials";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import type * as Html from "effect/ui/html/Html";

import { ShownOnce } from "#dashboard/components/copy/shown-once.ts";
import { SecretSchema } from "#dashboard/domain/session/secret.ts";
import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** A link that the dialog shows. `forget` takes the token out of it. */
export const ShownLinkSchema = Schema.Struct({
  ...Struct.pick(PasswordLinkSchema.fields, ["expiresAt"]),
  token: Schema.Option(SecretSchema),
});

export const shownLink = ({
  expiresAt,
  token,
}: typeof PasswordLinkSchema.Type) => ({
  expiresAt,
  token: Option.some(token),
});

export const forget = (link: typeof ShownLinkSchema.Type) => ({
  ...link,
  token: Option.none(),
});

/** The link in a dialog, with the button that copies it. `address` is the page where people set a password. `mailedTo` is the email that Louver sends the link to. */
export const LinkShown = <M>(
  html: Html.H<M>,
  options: {
    readonly address: string;
    readonly close: Parameters<typeof ShownOnce<M>>[1]["close"];
    readonly i18n: Translator;
    readonly link: typeof ShownLinkSchema.Type;
    readonly mailedTo: Option.Option<string>;
  }
) => {
  const { address, close, i18n, link, mailedTo } = options;
  const texts = usersTexts(i18n);
  const date = i18n.dateTime(link.expiresAt);

  return ShownOnce(html, {
    close,
    i18n,
    hint: Option.match(mailedTo, {
      onNone: () => texts.text("link.onlyNow", { date }),
      onSome: (email) => texts.text("link.alsoMailed", { date, email }),
    }),
    id: "password-link",
    label: texts.text("link.label"),
    secret: Option.map(link.token, (token) =>
      Redacted.make(`${address}#${Redacted.value(token)}`)
    ),
  });
};
