import type { PlacesSchema } from "@louver/contracts/ruleset/key-places";
import * as Arr from "effect/Array";
import * as Num from "effect/Number";
import * as Schema from "effect/Schema";

import { contextKeysTexts } from "#dashboard/texts/areas/context-keys/context-keys-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** How much loses a key. */
export const CountsSchema = Schema.Struct({
  flags: Schema.Natural,
  olderVersions: Schema.Natural,
  segments: Schema.Natural,
});

/** Counts what loses a key. */
export const countsOf = ({ things }: typeof PlacesSchema.Type) =>
  CountsSchema.make({
    flags: Arr.countBy(things, ({ type }) => type === "flag"),
    olderVersions: Num.sumAll(
      Arr.map(things, ({ olderVersions }) => olderVersions)
    ),
    segments: Arr.countBy(things, ({ type }) => type === "segment"),
  });

/** Names what there is at least one of, such as "one flag and 2 older versions". */
export const inWords = (i18n: Translator, counts: typeof CountsSchema.Type) => {
  const names = ["flags", "segments", "olderVersions"] as const;

  return i18n.list(
    Arr.flatMap(names, (name) =>
      counts[name] > 0
        ? [
            contextKeysTexts(i18n).text(`counts.${name}`, {
              count: counts[name],
            }),
          ]
        : []
    )
  );
};
