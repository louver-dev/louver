import type { EnvironmentId } from "@louver/contracts/id";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { Name } from "@louver/contracts/text";
import type * as Html from "effect/ui/html/Html";

import type { ChangeProblemSchema } from "#dashboard/projects/changes/change-problem.ts";
import {
  Change,
  ChangeQuestion,
} from "#dashboard/projects/changes/change-question.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { RenameEnvironment } from "./rename-environment.ts";

/**
 * The form for another name of an `environment`, and the question before it is deleted. An answer
 * can be about the environment of an earlier dialog, so the messages name it.
 */
export const EnvironmentDialogs = <M>(
  html: Html.H<M>,
  options: {
    readonly environment: typeof EnvironmentSchema.Type;
    readonly i18n: Translator;
    readonly onClose: M;
    /** With `isAsking`, the question about this environment is still open. */
    readonly onDeleted: (about: {
      readonly id: EnvironmentId;
      readonly isAsking: boolean;
      readonly name: string;
    }) => M;
    readonly onRefused: (about: {
      readonly name: string;
      readonly problem: typeof ChangeProblemSchema.Type;
    }) => M;
    readonly onRefusedName: (about: {
      readonly id: EnvironmentId;
      readonly name: string;
      readonly problem: typeof ChangeProblemSchema.Type;
    }) => M;
    readonly onSavedName: (about: {
      readonly id: EnvironmentId;
      readonly name: Name;
    }) => M;
    readonly open: string;
  }
) => {
  const { environment, i18n, onClose, onDeleted, onRefused, open } = options;
  const { id, key, name, projectId } = environment;
  const texts = settingsTexts(i18n);

  return html.div.children(
    RenameEnvironment(html, {
      onEmit: {
        RefusedRename: options.onRefusedName,
        RequestedClose: () => onClose,
        SavedName: options.onSavedName,
      },
      props: { environment, isOpen: open === "rename" },
    }),
    ChangeQuestion(html, {
      onEmit: {
        MadeChange: ({ change, isAsking }) =>
          Change.guards.DeleteEnvironment(change)
            ? onDeleted({
                isAsking,
                id: change.ref.environmentId,
                name: change.name,
              })
            : undefined,
        RefusedChange: onRefused,
        RequestedClose: () => onClose,
      },
      props: {
        change: Change.DeleteEnvironment({
          name,
          ref: { environmentId: id, projectId },
        }),
        confirm: texts.text("environments.confirmDelete"),
        isOpen: open === "delete",
        needsKey: {
          label: texts.text("environments.deleteKey", { key }),
          wanted: key,
          wrong: texts.text("environments.keyWrong"),
        },
        text: texts.text("environments.deleteLead"),
        title: texts.text("environments.deleteTitle", { name }),
      },
    })
  );
};
