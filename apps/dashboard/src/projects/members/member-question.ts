import type { UserId } from "@louver/contracts/user/user";

import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import type { Translator } from "../../texts/i18n.ts";
import { Change } from "../changes/change-question.ts";

/** The words of the question before somebody loses a role, or gives up their own. `ownId` is the signed-in user. */
export const memberQuestion = (
  i18n: Translator,
  change: ReturnType<typeof Change.RemoveMember | typeof Change.SetRole>,
  ownId: UserId
) => {
  const texts = settingsTexts(i18n);

  if (Change.guards.SetRole(change)) {
    return {
      confirm: texts.text("members.lowerConfirm"),
      text: texts.text("members.lowerText"),
      title: texts.text("members.lowerTitle", {
        role: texts.text(`members.roles.${change.ref.role}`),
      }),
    };
  }

  return change.ref.userId === ownId
    ? {
        confirm: texts.text("members.withdraw"),
        text: texts.text("members.withdrawText"),
        title: texts.text("members.withdrawTitle"),
      }
    : {
        confirm: texts.text("members.remove"),
        text: texts.text("members.removeText"),
        title: texts.text("members.removeTitle", { name: change.name }),
      };
};
