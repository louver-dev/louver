import * as Arr from "effect/Array";

import { writeValue } from "#dashboard/domain/written-values.ts";
import type { UnknownPart } from "#dashboard/flag-config/attributes/unknown-part.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";
import { namedValues, shorten } from "#dashboard/texts/short-list.ts";

/** Says what a rule asks for although no app describes it. */
export const unknownText = (i18n: Translator, part: UnknownPart) => {
  const { text } = editorTexts(i18n);
  const { name } = part;

  if (!("values" in part)) {
    return text(`unknown.${part.type}`, { name });
  }

  const needsQuotes = part.type === "quotes";

  const values = shorten(
    Arr.map(part.values, (value) =>
      writeValue(needsQuotes ? `${value}` : value)
    ),
    { i18n, limit: namedValues }
  );

  return text(`unknown.${part.type}`, {
    name,
    values: needsQuotes ? i18n.list(values) : i18n.either(values),
  });
};
