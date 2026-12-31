import type { EnvironmentId } from "@louver/contracts/id";
import type { SegmentRowSchema } from "@louver/contracts/segment/list/answer";
import type { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** What the list knows about a segment in an environment, or nothing if nobody has configured it there. */
export const segmentIn = (
  { environments }: typeof ListedSegmentSchema.Type,
  environment: EnvironmentId
) =>
  Arr.findFirst(
    environments,
    ({ environmentId, revision }) =>
      environmentId === environment && revision > 0
  );

/** How many flags use a segment in an environment. */
export const usesIn = (
  { environments }: Pick<typeof ListedSegmentSchema.Type, "environments">,
  environment: EnvironmentId
) =>
  Arr.findFirst(
    environments,
    ({ environmentId }) => environmentId === environment
  ).pipe(Option.match({ onNone: () => 0, onSome: ({ uses }) => uses }));

/** How many keys and rules a segment has in an environment. */
export const sizesIn = (
  segment: typeof ListedSegmentSchema.Type,
  environment: EnvironmentId
) =>
  Option.getOrElse(segmentIn(segment, environment), () => ({
    excluded: 0,
    included: 0,
    rules: 0,
  }));

/** Who is in a segment in an environment, such as "12 included, 2 rules". Keys that are only excluded leave it empty. */
export const sizeWords = (
  i18n: Translator,
  {
    excluded,
    included,
    rules,
  }: Pick<typeof SegmentRowSchema.Type, "excluded" | "included" | "rules">
) => {
  const { text } = segmentsTexts(i18n);

  const count = (part: "excluded" | "included" | "rules", many: number) =>
    many > 0 ? [text(`size.${part}`, { count: many })] : [];

  return Arr.join(
    [
      ...(included + rules === 0 ? [text("size.empty")] : []),
      ...count("included", included),
      ...count("rules", rules),
      ...count("excluded", excluded),
    ],
    ", "
  );
};
