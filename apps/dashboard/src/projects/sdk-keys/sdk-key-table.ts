import type { SdkKeySchema } from "@louver/contracts/sdk/key";
import { Button } from "@louver/ui/button";
import { Table } from "@louver/ui/table";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** The SDK keys of an environment. With `onDelete`, each has a button that asks to delete it. */
export const SdkKeyTable = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly items: readonly (typeof SdkKeySchema.Type)[];
    readonly labelledBy: string;
    readonly onDelete: ((sdkKey: typeof SdkKeySchema.Type) => M) | undefined;
  }
) => {
  const { i18n, items, labelledBy, onDelete } = options;
  const texts = settingsTexts(i18n);
  const remove = texts.text("delete");

  return Table(html, {
    labelledBy,
    actionColumn: onDelete === undefined ? undefined : remove,
    columns: [
      texts.text("sdkKeys.key"),
      texts.text("sdkKeys.kind"),
      texts.text("createdAt"),
    ],
    rows: Arr.map(items, (sdkKey) => ({
      action:
        onDelete === undefined
          ? undefined
          : Button(html, {
              isDanger: true,
              onPress: onDelete(sdkKey),
              variant: "quiet",
            })
              .attr("aria-label", `${remove}: ${sdkKey.name}`)
              .children(remove),
      cells: [
        { text: texts.text(`sdkKeys.kinds.${sdkKey.kind}`) },
        { text: i18n.date(sdkKey.createdAt) },
      ],
      key: sdkKey.id,
      note: texts.text("sdkKeys.lastCharacters", {
        characters: sdkKey.lastCharacters,
      }),
      title: sdkKey.name,
    })),
  });
};
