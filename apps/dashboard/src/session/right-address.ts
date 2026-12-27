import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Html from "effect/ui/html/Html";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

import { Entrance } from "../components/entrance/entrance.ts";
import { Notice } from "../components/notice.ts";
import { Texts } from "../texts/i18n.ts";

/**
 * Finds this page at the address where people can sign in, for a browser that opened Louver at
 * another address of the same server. The result is nothing if the page is already there.
 */
export const RightAddress = Context.Reference<
  Effect.Effect<Option.Option<string>>
>("@louver/dashboard/session/right-address/RightAddress", {
  defaultValue: () => Effect.succeedNone,
});

const Message = UiSchema.TaggedEnum({
  FoundAddress: { href: Schema.Option(Schema.String) },
});

const findAddress = Subscription.make(
  "FindAddress",
  RightAddress.pipe(
    Effect.flatten,
    Effect.map((href) => Message.FoundAddress({ href })),
    Stream.fromEffect
  )
);

/**
 * Shows the `page` with a form for people who are not in Louver yet. At an address where the server
 * refuses every form, it shows a link to the `RightAddress` instead.
 */
export const AtRightAddress = Html.component({
  message: Message,
  model: Schema.Struct({ href: Schema.Option(Schema.String) }),
  name: "AtRightAddress",
  reads: { i18n: Texts },
  slots: ["page"],
}).make({
  init: () => ({ href: Option.none() }),
  subscriptions: () => [findAddress],
  update: { FoundAddress: (_state, { href }) => ({ href }) },
  view: (html, { href: found }) => {
    const { i18n } = html.reads;

    return html.div.children(
      Option.match(found, {
        onNone: () => html.slots.page,
        onSome: (href) =>
          Entrance(html, {
            children: [
              html.div.attr("role", "alert").children(
                Notice(html, {
                  action: [
                    html.a
                      .attr("href", href)
                      .class(
                        "font-semibold wrap-anywhere underline underline-offset-2"
                      )
                      .children(new URL(href).origin),
                  ],
                  lead: i18n.text("signIn.otherAddressLead"),
                  title: i18n.text("signIn.otherAddress"),
                })
              ),
            ],
            stage: "closed",
          }),
      })
    );
  },
});
