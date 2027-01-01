import type { SdkKeySchema } from "@louver/contracts/sdk/key";
import { Button } from "@louver/ui/button";
import { Table } from "@louver/ui/table";
import * as Arr from "effect/Array";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import { MoreRows } from "#dashboard/projects/components/more-rows.ts";
import type { ShownSdkKeysSchema } from "#dashboard/projects/queries/project/list-sdk-keys.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const NextKey = Html.ref("NextSdkKey", "th");

/** Moves the focus to the SDK key at `firstNew`. */
export const focusSdkKey = HtmlCommand.Focus.make({ ref: NextKey }).pipe(
  Command.asNoop
);

/**
 * The SDK keys of an environment. With `onDelete`, each has a button that asks to delete it. The `page`
 * has only the first keys, and the table asks for more before a person sees the end of them.
 */
export const SdkKeyTable = <M>(
  html: Html.H<M>,
  options: {
    /** Which of all keys in the table the focus goes to with `focusSdkKey`. */
    readonly firstNew: number | undefined;
    readonly i18n: Translator;
    readonly labelledBy: string;
    readonly onDelete: ((sdkKey: typeof SdkKeySchema.Type) => M) | undefined;
    /** The focus has to go to the key at this place. */
    readonly onFocus: (place: number) => M;
    /** The table needs more keys. It can come several times. */
    readonly onMore: M;
    readonly page: typeof ShownSdkKeysSchema.Type;
  }
) => {
  const { firstNew, i18n, labelledBy, onDelete, onFocus, onMore, page } =
    options;

  const { count, question, rows } = page;
  const texts = settingsTexts(i18n);
  const remove = texts.text("delete");

  return html.div.class("@container kept-height").children(
    Table(html, {
      count,
      labelledBy,
      actionColumn: onDelete === undefined ? undefined : remove,
      columns: [
        texts.text("sdkKeys.key"),
        texts.text("sdkKeys.kind"),
        texts.text("createdAt"),
      ],
      rows: Arr.map(rows, (sdkKey, place) => ({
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
        nameRef: place === firstNew ? NextKey : undefined,
        note: texts.text("sdkKeys.lastCharacters", {
          characters: sdkKey.lastCharacters,
        }),
        title: sdkKey.name,
      })),
    }),
    MoreRows(html, {
      onFocus,
      onMore,
      end: texts.text("sdkKeys.mostShown", { rows: i18n.number(rows.length) }),
      more: texts.text("sdkKeys.more"),
      page: {
        ...page,
        question: { language: i18n.language, query: question.query },
      },
      rowLook: "text-[3.6875rem] @max-2xl:text-[6.4375rem]",
    })
  );
};
