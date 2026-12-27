import { CopyLine } from "@louver/ui/copy-line";
import { QrCode } from "@louver/ui/qr-code";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import type * as Html from "effect/ui/html/Html";

import { copyTexts } from "../../components/copy/copy-texts.ts";
import { profileTexts } from "../../texts/areas/profile/profile-texts.ts";
import type { Translator } from "../../texts/i18n.ts";

const keyIn = (address: string) =>
  new URL(address).searchParams.get("secret") ?? "";

/**
 * The key for an authenticator app: as a picture for the camera of a phone, as a link for an app
 * on this phone, and as a text. Without an `address`, a free space stands in its place while the
 * dialog goes away.
 */
export const AppKey = <M>(
  html: Html.H<M>,
  options: {
    readonly address: Option.Option<Redacted.Redacted>;
    readonly i18n: Translator;
  }
) => {
  const { i18n } = options;
  const texts = profileTexts(i18n);

  return Option.match(options.address, {
    onNone: () => html.div.class("h-68"),
    onSome: (address) =>
      html.div.class("grid gap-4").children(
        QrCode(html, { label: texts.text("twoFactor.picture"), text: address }),
        html.a
          .attr("href", Redacted.value(address))
          .class(
            "hidden min-h-11 items-center justify-self-start underline underline-offset-3 pointer-coarse:inline-flex"
          )
          .children(texts.text("twoFactor.openApp")),
        CopyLine(html, {
          props: {
            id: "two-factor-key",
            label: texts.text("twoFactor.key"),
            texts: copyTexts(i18n),
            value: Redacted.make(address.pipe(Redacted.value, keyIn)),
          },
        })
      ),
  });
};
