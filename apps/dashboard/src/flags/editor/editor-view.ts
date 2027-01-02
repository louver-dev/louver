import type { EnvironmentId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import type { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Rec from "effect/Record";
import type * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";

import { hasEmail } from "#dashboard/domain/has-email.ts";
import type { CheckFieldSchema } from "#dashboard/flag-config/attributes/check-fields.ts";
import type { KnownAttribute } from "#dashboard/flag-config/attributes/known.ts";
import { keyOf } from "#dashboard/flag-config/drafts/all-drafts.ts";
import type { AllDraftsSchema } from "#dashboard/flag-config/drafts/all-drafts.ts";
import type { Owner } from "#dashboard/flag-config/drafts/owner.ts";
import { editable } from "#dashboard/flag-config/editable/config.ts";
import type { EditableConfig } from "#dashboard/flag-config/editable/config.ts";
import { ruleMarks } from "#dashboard/flag-config/rule-marks.ts";
import type { TargetSchema } from "#dashboard/flag-config/targets/targets.ts";
import { segmentNameOf } from "#dashboard/projects/name-of.ts";
import type { ListAttributes } from "#dashboard/projects/queries/project/list-attributes.ts";
import type { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import type {
  EditorMessage,
  EditorModelSchema,
  EditorPropsSchema,
} from "./editor-message.ts";

/** The builder for the parts of the editor. */
export type EditorHtml = Html.H<typeof EditorMessage.Type>;

/** What every part of the editor knows. */
export interface EditorView {
  /** What apps say about the attributes of their users, as the editor loaded it, and the newest version of the project. */
  readonly answers: {
    readonly attributes: Query.Result<typeof ListAttributes>;
    readonly version: Query.Result<typeof WatchVersion>;
  };
  /** How often the page asked the person to complete a row. */
  readonly asks: number;
  readonly config: EditableConfig;
  readonly decidingRow: Option.Option<string>;
  readonly flag: Owner;
  readonly i18n: Translator;
  readonly isOwner: boolean;
  /** What apps say about the attributes of their users, or nothing until it is loaded. */
  readonly known: readonly KnownAttribute[];
  readonly markOf: ReturnType<typeof ruleMarks>;
  readonly model: typeof EditorModelSchema.Type;
  /** The keys to add to the exceptions, while the form for them is open. */
  readonly newTarget: Option.Option<typeof TargetSchema.Type>;
  readonly open: readonly string[];
  /** Where a flag finds segments for its rules, with the addresses of the pages about them. */
  readonly segmentScope?: {
    readonly environmentId: EnvironmentId;
    readonly goneSegments: readonly string[];
    readonly hasSegments: boolean;
    readonly list: string;
    readonly page: (segmentKey: EntityKey) => string;
  };
  readonly segmentName: (key: string) => string;
  readonly segments: readonly Pick<
    typeof ProjectSegmentSchema.Type,
    "key" | "name"
  >[];
  /** The kinds and attributes to suggest beside those of the draft. */
  readonly used: readonly (typeof CheckFieldSchema.Type)[];
}

/** The configuration that the editor shows: the draft, or the saved one without a draft. */
export const configIn = ({
  current,
  draft,
}: Pick<typeof EditorPropsSchema.Type, "current" | "draft">) =>
  draft.pipe(
    Option.map(({ config }) => config),
    Option.getOrElse(() => editable(current.config))
  );

/** What the person types into the form for new exceptions, while it is open. */
export const newTargetIn = (
  drafts: typeof AllDraftsSchema.Type,
  { place }: Pick<typeof EditorPropsSchema.Type, "place">
) =>
  Rec.get(drafts.newTargets, keyOf(place)).pipe(Option.map(({ now }) => now));

const scopeOf = ({
  env,
  environmentId,
  goneSegments,
  hasSegments,
  projectKey,
}: NonNullable<(typeof EditorPropsSchema.Type)["scope"]>) =>
  ({
    environmentId,
    goneSegments,
    hasSegments,
    list: AppRoute.Segments.href({ params: { projectKey }, search: { env } }),
    page: (segmentKey) =>
      AppRoute.Segment.href({
        params: { projectKey, segmentKey },
        search: { env },
      }),
  }) satisfies EditorView["segmentScope"];

/** What the panel of an editor draws. */
export const viewOf = (options: {
  readonly drafts: typeof AllDraftsSchema.Type;
  readonly i18n: Translator;
  readonly model: EditorView["model"];
  readonly props: typeof EditorPropsSchema.Type;
  readonly queries: EditorView["answers"];
}) => {
  const { drafts, i18n, model, props, queries } = options;

  const { asked, decidingRow, draft, flag, isOwner } = props;
  const { open, scope, segments, used } = props;

  return {
    flag,
    i18n,
    isOwner,
    model,
    open,
    segments,
    used,
    answers: queries,
    asks: asked.count,
    decidingRow,
    newTarget: newTargetIn(drafts, props),
    config: configIn(props),
    known: AsyncResult.value(queries.attributes).pipe(
      Option.match({ onNone: () => [], onSome: ({ attributes }) => attributes })
    ),
    markOf: Option.match(draft, {
      onNone: () => () => Option.none(),
      onSome: ruleMarks,
    }),
    segmentName: segmentNameOf(segments),
    ...(scope && { segmentScope: scopeOf(scope) }),
  } satisfies EditorView;
};

/** Advises against an email in a field for keys or values, and leads an owner to the page that deletes one. */
export const emailNote = (
  { i18n, isOwner }: Pick<EditorView, "i18n" | "isOwner">,
  written: string
) => {
  const { text } = editorTexts(i18n);

  return hasEmail(written)
    ? {
        note: text("emailNote"),
        noteLink: isOwner
          ? { href: AppRoute.DeleteKey.href(), text: text("deleteKey") }
          : undefined,
      }
    : { note: "" };
};
