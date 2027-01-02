import { Button } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { installationLogTexts } from "#dashboard/texts/areas/installation-log/installation-log-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { TimesDialog } from "./times-dialog.ts";

const Message = UiSchema.TaggedEnum({ PressedOpen: {}, RequestedClose: {} });

/** The button for owners that opens the question how long the entries of the audit log stay. */
export const EntryTimes = Html.component({
  message: Message,
  model: Schema.Struct({ hasOpened: Schema.Boolean, isOpen: Schema.Boolean }),
  name: "EntryTimes",
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ hasOpened: false, isOpen: false }),
  update: {
    PressedOpen: (state) => state.evolve({ hasOpened: true, isOpen: true }),
    RequestedClose: (state) => state.evolve({ isOpen: false }),
  },
  view: (html, { hasOpened, isOpen }) =>
    html.div.children(
      Button(html, { onPress: Message.PressedOpen() }).children(
        installationLogTexts(html.reads.i18n).text("entryTimes.title")
      ),
      hasOpened &&
        TimesDialog(html, {
          onEmit: { RequestedClose: () => Message.RequestedClose() },
          props: { isOpen },
        })
    ),
});
