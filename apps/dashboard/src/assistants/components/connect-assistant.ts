import { CopyLine } from "@louver/ui/copy-line";
import { Panel } from "@louver/ui/panel";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";

import { copyTexts } from "#dashboard/components/copy/copy-texts.ts";
import { FindAddress } from "#dashboard/components/copy/find-address.ts";
import { assistantsTexts } from "#dashboard/texts/areas/assistants/assistants-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Message = UiSchema.TaggedEnum({
  CompletedFindAddress: { address: Schema.String },
});

/** The commands and the address that connect an assistant with this installation. */
export const ConnectAssistant = Html.component({
  message: Message,
  model: Schema.Struct({ address: Schema.String }),
  name: "ConnectAssistant",
  reads: { i18n: Texts },
}).make({
  init: () => ({ address: "" }),
  update: {
    CompletedFindAddress: (state, { address }) => state.evolve({ address }),
  },
  view: (html, { address }) => {
    const { i18n } = html.reads;
    const texts = assistantsTexts(i18n);

    const line = (
      id: string,
      text: {
        readonly label: string;
        readonly value: string;
      }
    ) =>
      CopyLine(html, {
        key: id,
        props: {
          ...text,
          id: `connect-${id}`,
          texts: copyTexts(i18n),
        },
      });

    return html.section
      .attr("aria-labelledby", "connect-assistant")
      .class("mt-8 max-w-230")
      .children(
        html.h2
          .id("connect-assistant")
          .class("mb-2.5 font-bold")
          .children(texts.text("connect")),
        Panel(html)
          .class("grid gap-4 p-4")
          .onMount(
            FindAddress({ path: "/louver/mcp" }).pipe(
              Mount.map((found) =>
                Message.CompletedFindAddress({ address: found })
              )
            )
          )
          .children(
            line("claude-code", {
              label: "Claude Code",
              value: `claude mcp add --transport http louver ${address}`,
            }),
            line("claude-code-sign-in", {
              label: texts.text("claudeCodeSignIn"),
              value: "claude mcp login louver",
            }),
            line("codex", {
              label: "Codex",
              value: `codex mcp add louver --url ${address}`,
            }),
            line("others", {
              label: texts.text("others"),
              value: address,
            }),
            html.p
              .class("text-pretty text-soft")
              .children(texts.text("firstTime"))
          )
      );
  },
});
