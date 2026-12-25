import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { EditableConfig } from "../../flag-config/editable/config.ts";
import type { ruleMarks } from "../../flag-config/rule-marks.ts";
import type { Translator } from "../../texts/i18n.ts";
import type { EditorMessage, EditorModelSchema } from "./editor-message.ts";

/** The builder for the parts of the editor. */
export type EditorHtml = Html.H<typeof EditorMessage.Type>;

/** What every part of the editor knows. */
export interface EditorView {
  readonly config: EditableConfig;
  readonly decidingRow: Option.Option<string>;
  readonly flag: typeof FlagOverviewSchema.Type;
  readonly i18n: Translator;
  readonly markOf: ReturnType<typeof ruleMarks>;
  readonly model: typeof EditorModelSchema.Type;
  readonly open: readonly string[];
  readonly segmentName: (key: string) => string;
  readonly segments: readonly { readonly key: string; readonly name: string }[];
}
