import { UserSchema } from "@louver/contracts/user/user";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import {
  loadAgain,
  loadStatus,
} from "#dashboard/components/page-state/load.ts";
import { PagePart } from "#dashboard/components/page-state/page-part.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { mailsTexts } from "#dashboard/texts/areas/mails/mails-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { BrandForm } from "./brand-form.ts";
import { GetMailSettings } from "./get-mail-settings.ts";
import { SendTest } from "./send-test.ts";

const Message = UiSchema.TaggedEnum({ PressedRetry: {} });

const RetrySettings = loadAgain("mails/RetrySettings", GetMailSettings);

const MailsOverviewNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "MailsOverview",
  props: Schema.Struct({ user: UserSchema }),
  queries: { settings: { args: () => ({}), query: GetMailSettings } },
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: { PressedRetry: (state) => state.run(RetrySettings.make()) },
  view: (html) => {
    const texts = mailsTexts(html.reads.i18n);
    const { settings } = html.queries;

    const page = AsyncResult.value(settings).pipe(
      Option.map(({ brand, isOn }) =>
        html.div.class("mt-6").children(
          PagePart(html, {
            children: [BrandForm(html, { props: { brand } })],
            id: "mail-brand",
            lead: texts.text("brandLead"),
            title: texts.text("brandTitle"),
          }),
          PagePart(html, {
            children: [
              isOn
                ? SendTest(html, {})
                : html.p.class("text-pretty").children(texts.text("off")),
            ],
            id: "mail-test",
            lead: isOn
              ? texts.text("test.lead", { email: html.props.user.email })
              : undefined,
            title: texts.text("test.title"),
          })
        )
      ),
      Option.getOrUndefined
    );

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: { size: "page", status: loadStatus(settings) },
      slots: { page },
    });
  },
});

/** How the mails look, and a test of the mail server. `user` is the signed-in owner. */
export const MailsOverview = MailsOverviewNoDeps.pipe(
  Component.provide(
    GetMailSettings.layer.pipe(Layer.provide(LouverClient.layer))
  )
);
