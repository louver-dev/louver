import { UserSchema } from "@louver/contracts/user/user";
import { TextButton } from "@louver/ui/text-link";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { Question } from "#dashboard/components/question.ts";
import { SayUnsaved } from "#dashboard/session/take-back.ts";
import { auditLogTexts } from "#dashboard/texts/areas/audit-log/audit-log-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { RunRemoveName } from "./run-remove-name.ts";

const Message = UiSchema.TaggedEnum({
  ConfirmedRemoval: {},
  FailedRunRemoveName: {},
  SucceededRunRemoveName: {},
  ToggledQuestion: { isOpen: Schema.Boolean },
});

const TakeOutNameNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({ hasFailed: Schema.Boolean, isAsking: Schema.Boolean }),
  name: "TakeOutName",
  props: Schema.Struct({ name: Schema.String, userId: UserSchema.fields.id }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ hasFailed: false, isAsking: false }),
  update: {
    ConfirmedRemoval: (state) =>
      state.evolve({ hasFailed: false }).run(
        RunRemoveName.make({ userId: state.props.userId }).pipe(
          Command.match({
            onFailure: () => Message.FailedRunRemoveName(),
            onSuccess: () => Message.SucceededRunRemoveName(),
          })
        )
      ),
    FailedRunRemoveName: (state) =>
      state.model.isAsking
        ? state.evolve({ hasFailed: true })
        : state.run(SayUnsaved.make()),
    SucceededRunRemoveName: (state) => state.evolve({ isAsking: false }),
    ToggledQuestion: (state, { isOpen }) =>
      state.evolve({ hasFailed: false, isAsking: isOpen }),
  },
  view: (html, { hasFailed, isAsking }) => {
    const { name } = html.props;
    const { i18n } = html.reads;
    const { text } = auditLogTexts(i18n);

    return html.span.children(
      TextButton(html, { onPress: Message.ToggledQuestion({ isOpen: true }) })
        .attr("aria-label", text("takeOut.actionFor", { name }))
        .children(text("takeOut.action")),
      Question(html, {
        i18n,
        confirm: text("takeOut.action"),
        isBusy: html.isRunning(RunRemoveName),
        isOpen: isAsking,
        onConfirm: Message.ConfirmedRemoval(),
        onToggle: (isOpen) => Message.ToggledQuestion({ isOpen }),
        problem: hasFailed ? i18n.text("form.unanswered") : undefined,
        text: text("takeOut.question"),
        title: text("takeOut.title", { name }),
      })
    );
  },
});

/** The button that takes the name of a removed user out of the whole audit log, after a question. Leave it out once the name is gone. */
export const TakeOutName = TakeOutNameNoDeps.pipe(
  Component.provide(RunRemoveName.live)
);
