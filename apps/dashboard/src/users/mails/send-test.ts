import { MailNotSent } from "@louver/contracts/mail/not-sent";
import { MailRpcs } from "@louver/rpc/mails";
import { Button } from "@louver/ui/button";
import { ErrorText } from "@louver/ui/error-text";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiRpc from "effect/ui/UiRpc";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { BusyStatus } from "#dashboard/components/form/busy-status.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { mailsTexts } from "#dashboard/texts/areas/mails/mails-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

class RunSendTest extends UiRpc.CommandService<RunSendTest>()(
  "mails/RunSendTest",
  {
    client: LouverClient,
    group: MailRpcs,
    tag: "mails.sendTest",
  }
) {}

const Outcome = UiSchema.TaggedEnum({
  None: {},
  NotSent: { reason: Schema.String },
  Sent: {},
  Unanswered: {},
});

const Message = UiSchema.TaggedEnum({
  CompletedRunSendTest: { outcome: Outcome },
  PressedSend: {},
});

const isNotSent = Schema.is(MailNotSent);

const SendTestNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({ outcome: Outcome }),
  name: "SendTest",
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ outcome: Outcome.None() }),
  update: {
    CompletedRunSendTest: (state, { outcome }) => state.evolve({ outcome }),
    PressedSend: (state) =>
      state.evolve({ outcome: Outcome.None() }).run(
        RunSendTest.make({ language: state.reads.i18n.language }).pipe(
          Command.match({
            onFailure: (error) =>
              Message.CompletedRunSendTest({
                outcome: isNotSent(error)
                  ? Outcome.NotSent({ reason: error.reason })
                  : Outcome.Unanswered(),
              }),
            onSuccess: () =>
              Message.CompletedRunSendTest({ outcome: Outcome.Sent() }),
          })
        )
      ),
  },
  view: (html, { outcome }) => {
    const { i18n } = html.reads;
    const texts = mailsTexts(i18n);
    const isBusy = html.isRunning(RunSendTest);

    const problem = Outcome.match(outcome, {
      None: () => false as const,
      NotSent: ({ reason }) => texts.text("test.notSent", { reason }),
      Sent: () => false as const,
      Unanswered: () => i18n.text("form.unanswered"),
    });

    return html.div.class("grid justify-items-start gap-3").children(
      BusyStatus(html, { i18n, isBusy }),
      ErrorText(html).children(problem),
      Button(html, { busy: isBusy, onPress: Message.PressedSend() }).children(
        texts.text("test.send")
      ),
      html.p
        .attr("role", "status")
        .class("text-pretty text-soft empty:sr-only")
        .children(Outcome.guards.Sent(outcome) && texts.text("test.sent"))
    );
  },
});

/** The button that sends a mail to the signed-in owner, and says why if it did not work. */
export const SendTest = SendTestNoDeps.pipe(
  Component.provide(changeLayer(RunSendTest))
);
