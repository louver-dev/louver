import type * as Html from "effect/ui/html/Html";

import { editable } from "#dashboard/flag-config/editable/config.ts";
import type { EditorPartOptions } from "#dashboard/flags/drafts/draft-parts.ts";
import { RuleSteps } from "#dashboard/flags/rules/rules-panel.ts";

import { MembersEditor } from "./members-editor.ts";
import { MembersFrame } from "./members-frame.ts";

/** Who belongs to a segment: to change for a person who may do that, and to read for everybody else. */
export const MembersPart = <M>(
  html: Html.H<M>,
  { canEdit, i18n, onEdit, onOpen, ...props }: EditorPartOptions<M>
) =>
  html.div.children(
    canEdit
      ? MembersEditor(html, {
          props,
          onEmit: {
            ChangedOpenRows: ({ open }) => onOpen(open),
            EditedConfig: ({ edit }) => onEdit(edit),
          },
        })
      : MembersFrame(html, {
          i18n,
          rows: [
            RuleSteps(html, {
              i18n,
              config: editable(props.current.config),
              decidingRow: props.decidingRow,
              flag: props.flag,
              segmentName: (key) => key,
            }),
          ],
        })
  );
