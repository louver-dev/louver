import type { SdkKeyKind } from "@louver/contracts/sdk/key";
import type * as Html from "effect/ui/html/Html";

import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const codeFor = {
  client: 'createClient({ context, sdkKey: "louver_client_…", url })',
  server: 'Flags.layerRemote({ sdkKey: Config.Redacted("LOUVER_KEY"), url })',
};

/** Shows how an app uses a new key, in one line of code. */
export const KeyUse = <M>(
  html: Html.H<M>,
  options: { readonly i18n: Translator; readonly kind: SdkKeyKind }
) => {
  const { i18n, kind } = options;

  return html.div.children(
    html.p.children(settingsTexts(i18n).text(`sdkKeys.${kind}Use`)),
    html.code
      .attr("translate", "no")
      .class(
        "mt-1.5 block rounded-md bg-sunk px-2.5 py-2 font-mono text-sm wrap-anywhere"
      )
      .children(codeFor[kind])
  );
};
