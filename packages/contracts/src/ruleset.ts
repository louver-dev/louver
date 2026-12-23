import type { Ruleset } from "@louver/core/ruleset";
import { Schema } from "effect";

import { FlagSchema } from "#contracts/flag.ts";
import { recordByKey } from "#contracts/key.ts";
import { modelSchema } from "#contracts/model.ts";
import { SegmentSchema } from "#contracts/segment.ts";

const usesKnownSegments = Schema.makeFilter<Ruleset>(({ flags, segments }) =>
  Object.entries(flags).flatMap(([key, { rules }]) =>
    rules.flatMap(({ conditions }, rule) =>
      conditions.flatMap((condition, index) =>
        condition.type === "segment" &&
        !Object.hasOwn(segments, condition.segment)
          ? {
              issue: `segment "${condition.segment}" does not exist`,
              path: [
                "flags",
                key,
                "rules",
                rule,
                "conditions",
                index,
                "segment",
              ],
            }
          : []
      )
    )
  )
);

export const RulesetSchema = modelSchema<Ruleset>()(
  Schema.Struct({
    version: Schema.Natural,
    flags: recordByKey(FlagSchema),
    segments: recordByKey(SegmentSchema),
  }).check(usesKnownSegments)
);
