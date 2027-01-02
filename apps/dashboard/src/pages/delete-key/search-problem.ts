import * as Match from "effect/Match";
import * as Schema from "effect/Schema";

import { contextKeysTexts } from "#dashboard/texts/areas/context-keys/context-keys-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** Why a search did not work: projects changed all the time, the person is not an owner any more, or Louver did not answer. */
export const SearchProblemSchema = Schema.Literals([
  "changing",
  "forbidden",
  "unavailable",
]);

/** Finds out why a search did not work. */
export const searchProblem = (error: { readonly _tag: string }) =>
  Match.value(error).pipe(
    Match.tag("PlacesChanged", () => "changing" as const),
    Match.tag("Forbidden", () => "forbidden" as const),
    Match.orElse(() => "unavailable" as const)
  );

/** Says it to the person. */
export const searchProblemText = (
  i18n: Translator,
  problem: typeof SearchProblemSchema.Type
) =>
  problem === "unavailable"
    ? i18n.text("form.unavailable")
    : contextKeysTexts(i18n).text(`problem.${problem}`);
