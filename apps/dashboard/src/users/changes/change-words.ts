import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { Change } from "./change.ts";
import type { ChangeProblemSchema } from "./change.ts";

/**
 * The question before a change, and what the page says after it. `isOwn` is for a person who
 * changes their own account.
 */
export const changeWords = (
  i18n: Translator,
  change: typeof Change.Type,
  isOwn: boolean
) => {
  const texts = usersTexts(i18n);
  const { name } = change.person;

  const loss = (kind: "remove" | "takeOwner") => ({
    confirm: texts.text(`${kind}.action`),
    done: texts.text(`${kind}.done`, { name }),
    isDanger: true,
    text: isOwn
      ? texts.text(`${kind}.ownQuestion`)
      : texts.text(`${kind}.question`, { name }),
    title: isOwn
      ? texts.text(`${kind}.ownTitle`)
      : texts.text(`${kind}.title`, { name }),
  });

  return Change.match(change, {
    GiveOwner: () => ({
      confirm: texts.text("giveOwner.action"),
      done: texts.text("giveOwner.done", { name }),
      isDanger: false,
      text: texts.text("giveOwner.question"),
      title: texts.text("giveOwner.title", { name }),
    }),
    Remove: () => loss("remove"),
    RemoveTwoFactor: () => ({
      confirm: texts.text("removeTwoFactor.confirm"),
      done: texts.text("removeTwoFactor.done", { name }),
      isDanger: true,
      text: texts.text("removeTwoFactor.question", { name }),
      title: texts.text("removeTwoFactor.title", { name }),
    }),
    TakeOwner: () => loss("takeOwner"),
  });
};

/** What the page says when a change worked, or why it did not. */
export const changeNews = (
  i18n: Translator,
  change: typeof Change.Type,
  result: {
    readonly isOwn: boolean;
    readonly problem: Option.Option<typeof ChangeProblemSchema.Type>;
  }
) => {
  const texts = usersTexts(i18n);
  const { name } = change.person;

  return Option.match(result.problem, {
    onNone: () => changeWords(i18n, change, result.isOwn).done,
    onSome: (reason) =>
      reason === "unavailable"
        ? texts.text("unanswered", { name })
        : Arr.join(
            [
              texts.text("unchanged", { name }),
              texts.text(`problem.${reason}`),
            ],
            " "
          ),
  });
};
