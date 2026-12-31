import { CurrentConfigSchema } from "@louver/contracts/flag/config";
import { ProjectIdSchema } from "@louver/contracts/id";
import { RuleSegmentSchema } from "@louver/contracts/segment/by-key";
import { OtherUserSchema } from "@louver/contracts/user/listed-user";
import * as Schema from "effect/Schema";

import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { DraftPlaceSchema } from "./all-drafts.ts";
import type { RefusalSchema } from "./draft-entry.ts";

const WordsSchema = Schema.Struct({
  added: Schema.String,
  changed: Schema.String,
  gets: Schema.String,
  invalid: Schema.String,
  missing: Schema.String,
  removed: Schema.String,
  review: Schema.String,
  tooLarge: Schema.String,
});

/**
 * What a draft belongs to: a flag, or something else that has the shape of one, such as a segment.
 * It then has `words` of its own for what people read about flags, in the language of the page.
 */
export const OwnerSchema = Schema.Struct({
  defaultVariants: Schema.Struct({ off: Schema.String, on: Schema.String }),
  /** The variant whose exceptions Louver asks for before all others, whatever their order is. */
  firstVariant: Schema.optionalKey(Schema.String),
  key: Schema.String,
  projectId: ProjectIdSchema,
  variants: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.optionalKey(Schema.String),
      value: Schema.Json,
    })
  ),
  words: Schema.optionalKey(WordsSchema),
});

/** The type of what a draft belongs to. */
export type Owner = typeof OwnerSchema.Type;

/** What every part of a page needs that shows a draft or a version of `flag`. `current` is the version in use. */
export const VersionPropsSchema = Schema.Struct({
  current: CurrentConfigSchema,
  flag: OwnerSchema,
  people: Schema.Array(OtherUserSchema),
  place: DraftPlaceSchema,
});

/** What every part of a page needs that shows a draft and what it changes. */
export const DraftPropsSchema = Schema.Struct({
  ...VersionPropsSchema.fields,
  /** The segments that the versions ask for, as far as they are loaded and still there. */
  segments: Schema.Array(RuleSegmentSchema),
});

/** The words for a draft of `owner`: for keys that have a variant of their own, for the review, and for why the server refused it. */
export const wordsOf = (i18n: Translator, { words }: Pick<Owner, "words">) =>
  words ??
  ({
    added: i18n.text("change.addedTargets"),
    changed: i18n.text("change.changedTargets"),
    gets: i18n.text("rules.gets"),
    invalid: editorTexts(i18n).text("draft.refused.invalid"),
    missing: editorTexts(i18n).text("draft.refused.missing"),
    removed: i18n.text("change.removedTargets"),
    review: editorTexts(i18n).text("draft.review.lead"),
    tooLarge: editorTexts(i18n).text("draft.refused.tooLarge"),
  } satisfies typeof WordsSchema.Type);

/** Why the server did not save the draft of `owner`. */
export const refusalText = (
  i18n: Translator,
  owner: Pick<Owner, "words">,
  refusal: typeof RefusalSchema.Type
) =>
  refusal === "invalid" || refusal === "missing" || refusal === "tooLarge"
    ? wordsOf(i18n, owner)[refusal]
    : editorTexts(i18n).text(`draft.refused.${refusal}`);
