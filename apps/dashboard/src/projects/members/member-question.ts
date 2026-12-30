import { Change } from "#dashboard/projects/changes/change-question.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** The words of the question before somebody loses a role, or gives up their own. */
export const memberQuestion = (
  i18n: Translator,
  change: ReturnType<
    | typeof Change.GiveUpRole
    | typeof Change.RemoveMember
    | typeof Change.SetRole
  >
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

  return Change.guards.GiveUpRole(change)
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
