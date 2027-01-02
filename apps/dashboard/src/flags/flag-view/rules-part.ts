import type { CurrentConfigSchema } from "@louver/contracts/flag/config";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { RuleSegmentSchema } from "@louver/contracts/segment/by-key";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { CheckFieldSchema } from "#dashboard/flag-config/attributes/check-fields.ts";
import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { draftOf } from "#dashboard/flag-config/draft.ts";
import type { Draft } from "#dashboard/flag-config/draft.ts";
import { editable } from "#dashboard/flag-config/editable/config.ts";
import { TakeFrom } from "#dashboard/flags/drafts/take-from.ts";
import type { EditorPropsSchema } from "#dashboard/flags/editor/editor-message.ts";
import { RulesEditor } from "#dashboard/flags/editor/rules-editor.ts";
import { RulesPanel } from "#dashboard/flags/rules/rules-panel.ts";
import { segmentNameOf } from "#dashboard/projects/name-of.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** The rules to change for a person who may do that, and to read for everybody else. */
export const RulesPart = <M>(
  html: Html.H<M>,
  options: {
    /** The row to complete, as `RulesEditor` takes it. */
    readonly asked: { readonly count: number; readonly row: string };
    readonly canEdit: boolean;
    readonly current: typeof CurrentConfigSchema.Type;
    /** The row that decided about the answer for a person. */
    readonly decidingRow: Option.Option<string>;
    readonly draft: Option.Option<Draft>;
    /** The other environments, to take their configuration over. */
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly flag: typeof FlagOverviewSchema.Type;
    readonly i18n: Translator;
    readonly isOwner: boolean;
    readonly onEdit: (edit: typeof ConfigEdit.Type) => M;
    /** The names of the rows whose fields are open now. */
    readonly onOpen: (open: readonly string[]) => M;
    readonly place: (typeof EditorPropsSchema.Type)["place"];
    readonly open: readonly string[];
    readonly scope: NonNullable<(typeof EditorPropsSchema.Type)["scope"]>;
    readonly segments: readonly (typeof RuleSegmentSchema.Type)[];
    /** What the flag and its segments depend on, to suggest it. */
    readonly used: readonly (typeof CheckFieldSchema.Type)[];
  }
) => {
  const {
    asked,
    current,
    decidingRow,
    draft,
    environments,
    flag,
    i18n,
    isOwner,
    open,
    place,
    scope,
    segments,
    used,
  } = options;

  if (!options.canEdit) {
    return RulesPanel(html, {
      decidingRow,
      flag,
      i18n,
      config: editable(current.config),
      segmentName: segmentNameOf(segments),
    });
  }

  return html.div.children(
    RulesEditor(html, {
      onEmit: {
        EditedConfig: ({ edit }) => options.onEdit(edit),
        ChangedOpenRows: ({ open: names }) => options.onOpen(names),
      },
      props: {
        asked,
        current,
        decidingRow,
        draft,
        flag,
        isOwner,
        open,
        place,
        scope,
        segments,
        used,
      },
    }),
    Arr.isReadonlyArrayNonEmpty(environments) &&
      TakeFrom(html, {
        onEmit: {
          TookConfig: ({ config }) =>
            options.onEdit(ConfigEdit.Replaced({ config })),
        },
        props: {
          environments,
          flag,
          draft: Option.getOrElse(draft, () => draftOf(current)),
        },
      })
  );
};
