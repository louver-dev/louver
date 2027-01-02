import * as Arr from "effect/Array";
import * as Match from "effect/Match";
import * as UiSchema from "effect/ui/UiSchema";

import { contextKeysTexts } from "#dashboard/texts/areas/context-keys/context-keys-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { CountsSchema, inWords } from "./counts.ts";

/** What happens to the key now, or how the last deletion ended. */
export const News = UiSchema.TaggedEnum({
  /** Somebody changed a project after the search, so this deletion did not start. */
  Changed: {},
  Deleted: { counts: CountsSchema },
  Deleting: {},
  /** The person is not an owner any more. */
  Forbidden: {},
  /** Louver deleted the key, but it can be back, because somebody changed a project meanwhile. */
  SavedAgain: { counts: CountsSchema },
  /** Nobody knows whether the deletion worked. */
  Unanswered: {},
});

/** Why a deletion did not work. */
export const failedDelete = (error: { readonly _tag: string }) =>
  Match.value(error).pipe(
    Match.tag("PlacesChanged", () => News.Changed()),
    Match.tag("Forbidden", () => News.Forbidden()),
    Match.orElse(() => News.Unanswered())
  );

/** Says it to the person. `search` is how the search after it ended, if it has: the page shows what it `found`, or it `failed`. */
export const newsText = (
  i18n: Translator,
  news: typeof News.Type,
  search: "failed" | "found" | undefined
) => {
  const { text } = contextKeysTexts(i18n);

  const shown = (name: "changed" | "deleted" | "savedAgain") =>
    search === "found" ? [text(`shown.${name}`)] : [];

  const sentences = News.match(news, {
    Changed: () => [text("changed"), ...shown("changed")],
    Deleted: ({ counts }) => [
      text("deleted", { places: inWords(i18n, counts) }),
      ...shown("deleted"),
      ...(search === "failed" ? [text("maybeLeft")] : []),
    ],
    Deleting: () => [text("deleting")],
    Forbidden: () => [text("forbidden")],
    SavedAgain: () => [text("savedAgain"), ...shown("savedAgain")],
    Unanswered: () => [text("unanswered")],
  });

  return Arr.join(sentences, " ");
};
