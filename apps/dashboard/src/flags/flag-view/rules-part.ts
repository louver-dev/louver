import { FlagIdSchema } from "@louver/contracts/id";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type * as Html from "effect/ui/html/Html";

import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { draftOf } from "#dashboard/flag-config/draft.ts";
import { editable } from "#dashboard/flag-config/editable/config.ts";
import type { EditorPartOptions } from "#dashboard/flags/drafts/draft-parts.ts";
import { TakeFrom } from "#dashboard/flags/drafts/take-from.ts";
import { RulesEditor } from "#dashboard/flags/editor/rules-editor.ts";
import { RulesPanel } from "#dashboard/flags/rules/rules-panel.ts";
import { segmentNameOf } from "#dashboard/projects/name-of.ts";

/** What the rules need besides what every editor gets. `environments` are the other ones, to take their configuration over. */
export const RulesExtraSchema = Schema.Struct({
  environments: Schema.Array(EnvironmentSchema),
  flagId: FlagIdSchema,
});

/** The rules to change for a person who may do that, and to read for everybody else. */
export const RulesPart = <M>(
  html: Html.H<M>,
  { canEdit, i18n, onEdit, onOpen, ...props }: EditorPartOptions<M>,
  { environments, flagId }: typeof RulesExtraSchema.Type
) =>
  html.div.children(
    canEdit
      ? RulesEditor(html, {
          props,
          onEmit: {
            ChangedOpenRows: ({ open }) => onOpen(open),
            EditedConfig: ({ edit }) => onEdit(edit),
          },
        })
      : RulesPanel(html, {
          i18n,
          config: editable(props.current.config),
          decidingRow: props.decidingRow,
          flag: props.flag,
          segmentName: segmentNameOf(props.segments),
        }),
    canEdit &&
      Arr.isReadonlyArrayNonEmpty(environments) &&
      TakeFrom(html, {
        onEmit: {
          TookConfig: ({ config }) => onEdit(ConfigEdit.Replaced({ config })),
        },
        props: {
          environments,
          draft: Option.getOrElse(props.draft, () => draftOf(props.current)),
          flag: { flagId, projectId: props.flag.projectId },
        },
      })
  );
