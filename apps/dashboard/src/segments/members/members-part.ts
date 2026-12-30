import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { editable } from "#dashboard/flag-config/editable/config.ts";
import type { EditorPropsSchema } from "#dashboard/flags/editor/editor-message.ts";
import { RuleSteps } from "#dashboard/flags/rules/rules-panel.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { MembersEditor } from "./members-editor.ts";
import { MembersFrame } from "./members-frame.ts";

/** Who belongs to a segment: to change for a person who may do that, and to read for everybody else. */
export const MembersPart = <M>(
  html: Html.H<M>,
  options: Omit<
    typeof EditorPropsSchema.Type,
    "decidingRow" | "scope" | "used"
  > & {
    readonly canEdit: boolean;
    readonly i18n: Translator;
    readonly onEdit: (edit: typeof ConfigEdit.Type) => M;
    /** The names of the rows whose fields are open now. */
    readonly onOpen: (open: readonly string[]) => M;
  }
) => {
  const { canEdit, i18n, onEdit, onOpen, ...props } = options;
  const decidingRow = Option.none();

  return canEdit
    ? MembersEditor(html, {
        onEmit: {
          ChangedOpenRows: ({ open }) => onOpen(open),
          EditedConfig: ({ edit }) => onEdit(edit),
        },
        props: { ...props, decidingRow, used: [] },
      })
    : MembersFrame(html, {
        i18n,
        rows: [
          RuleSteps(html, {
            decidingRow,
            i18n,
            config: editable(props.current.config),
            flag: props.flag,
            segmentName: (key) => key,
          }),
        ],
      });
};
