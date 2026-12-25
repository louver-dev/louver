import type { CurrentConfigSchema } from "@louver/contracts/flag/config";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import { ConfigEdit } from "../../flag-config/config-edit.ts";
import { changesIn } from "../../flag-config/draft.ts";
import type { Draft } from "../../flag-config/draft.ts";
import { editable } from "../../flag-config/editable/config.ts";
import type { Translator } from "../../i18n.ts";
import { segmentNameOf } from "../../projects/name-of.ts";
import { TakeFrom } from "../drafts/take-from.ts";
import { RulesEditor } from "../editor/rules-editor.ts";
import { RulesPanel } from "../rules/rules-panel.ts";

const presentIn = (
  draft: Option.Option<Draft>,
  { config }: typeof CurrentConfigSchema.Type
) =>
  Option.match(draft, {
    onNone: () => Option.some(config),
    onSome: (known) => {
      const { finished, unfinished } = changesIn(known);

      return Arr.isReadonlyArrayEmpty(unfinished)
        ? Option.some(finished)
        : Option.none();
    },
  });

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
    readonly onEdit: (edit: typeof ConfigEdit.Type) => M;
    readonly onToggle: (row: string) => M;
    readonly open: readonly string[];
    readonly segments: readonly (typeof ProjectSegmentSchema.Type)[];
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
    open,
    segments,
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
        Edited: ({ edit }) => options.onEdit(edit),
        ToggledRow: ({ row }) => options.onToggle(row),
      },
      props: { asked, current, decidingRow, draft, flag, open, segments },
    }),
    Arr.isReadonlyArrayNonEmpty(environments) &&
      TakeFrom(html, {
        onEmit: {
          Took: ({ config }) => options.onEdit(ConfigEdit.Replaced({ config })),
        },
        props: { environments, flag, present: presentIn(draft, current) },
      })
  );
};
