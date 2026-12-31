import { PasswordLinkSchema } from "@louver/contracts/user/credentials";
import { Dialog } from "@louver/ui/dialog";
import { ErrorText } from "@louver/ui/error-text";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { DialogButtons } from "#dashboard/components/form/dialog-buttons.ts";
import { SayUnsaved } from "#dashboard/session/take-back.ts";
import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import {
  ChangeProblemSchema,
  PersonSchema,
  changeProblem,
} from "#dashboard/users/changes/change.ts";

import { LinkShown, ShownLinkSchema, forget, shownLink } from "./link-shown.ts";
import { RunCreateLink } from "./run-create-link.ts";

const Events = UiSchema.TaggedEnum({ LostPerson: {} });

const Message = UiSchema.TaggedEnum({
  ConfirmedLink: {},
  FailedRunCreateLink: { problem: ChangeProblemSchema },
  SucceededRunCreateLink: { link: PasswordLinkSchema },
  Toggled: { isOpen: Schema.Boolean },
});

const CreateLinkNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    link: Schema.Option(ShownLinkSchema),
    problem: Schema.Option(ChangeProblemSchema),
  }),
  name: "CreateLink",
  props: Schema.Struct({ address: Schema.String, person: PersonSchema }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ isOpen: true, link: Option.none(), problem: Option.none() }),
  update: {
    ConfirmedLink: (state) =>
      state.evolve({ problem: Option.none() }).run(
        RunCreateLink.make({ userId: state.props.person.id }).pipe(
          Command.match({
            onFailure: (error) =>
              Message.FailedRunCreateLink({ problem: changeProblem(error) }),
            onSuccess: (link) => Message.SucceededRunCreateLink({ link }),
          })
        )
      ),
    FailedRunCreateLink: (state, { problem }) => {
      const next = state.evolve({ problem: Option.some(problem) });

      return state.model.isOpen ? next : next.run(SayUnsaved.make());
    },
    SucceededRunCreateLink: (state, { link }) =>
      state.evolve({ isOpen: true, link: Option.some(shownLink(link)) }),
    Toggled: (state, { isOpen }) => {
      const next = state.evolve({ isOpen, link: Option.map(forget) });

      return !isOpen && Option.contains(state.model.problem, "gone")
        ? next.emit(Events.LostPerson())
        : next;
    },
  },
  view: (html, { isOpen, link, problem }) => {
    const { address, person } = html.props;
    const { i18n } = html.reads;
    const texts = usersTexts(i18n);
    const { name } = person;
    const isReady = Option.isSome(link);

    return Dialog(html, {
      isOpen,
      children: (close) =>
        Option.match(link, {
          onNone: () => [
            ErrorText(html)
              .class("mt-3")
              .children(
                Option.map(problem, (reason) =>
                  texts.text(`problem.${reason}`)
                ).pipe(Option.getOrUndefined)
              ),
            DialogButtons(html, {
              close,
              i18n,
              confirm: texts.text("invite.submit"),
              isBusy: html.isRunning(RunCreateLink),
              onPress: Message.ConfirmedLink(),
            }),
          ],
          onSome: (shown) => [
            LinkShown(html, {
              address,
              close,
              i18n,
              link: shown,
              mailedTo: Option.none(),
            }),
          ],
        }),
      description: isReady ? undefined : texts.text("link.question", { name }),
      isLocked: isReady,
      onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
      title: texts.text(isReady ? "link.ready" : "link.title", { name }),
    });
  },
});

/**
 * Asks whether `person` should get a link for a new password, and then shows it once. `LostPerson`
 * comes when the dialog closes after the server said that the account is gone.
 */
export const CreateLink = CreateLinkNoDeps.pipe(
  Component.provide(RunCreateLink.live)
);
