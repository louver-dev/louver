import * as Num from "effect/Number";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { guardedSection } from "#dashboard/components/page-state/guarded-section.ts";
import { AccessKindSchema } from "#dashboard/projects/queries/project/list-access.ts";
import { AppRoute } from "#dashboard/routes.ts";

import { AccessPart } from "./access/part.ts";
import { ConnectAssistant } from "./connect-assistant.ts";

const Message = UiSchema.TaggedEnum({
  PressedRetry: { kind: AccessKindSchema },
});

/** What acts for the user without a password: the connected assistants, how to connect one, and the access tokens. */
export const AccessOverview = Html.component({
  message: Message,
  model: Schema.Struct({
    assistants: Schema.Natural,
    tokens: Schema.Natural,
  }),
  name: "AccessOverview",
  props: Schema.Struct({ route: AppRoute.subset(["Assistants"]) }),
}).make({
  init: () => ({ assistants: 0, tokens: 0 }),
  update: {
    PressedRetry: (state, { kind }) => state.evolve({ [kind]: Num.increment }),
  },
  view: (html, attempts) => {
    const part = (kind: typeof AccessKindSchema.Type) =>
      guardedSection(
        html,
        AccessPart(html, {
          key: kind,
          props: { kind, route: html.props.route },
        }),
        {
          attempt: attempts[kind],
          onRetry: Message.PressedRetry({ kind }),
        }
      );

    return html.div
      .class("group/access")
      .children(part("assistants"), ConnectAssistant(html, {}), part("tokens"));
  },
});
