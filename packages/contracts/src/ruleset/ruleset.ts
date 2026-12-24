import type { Ruleset } from "@louver/core/ruleset/ruleset";
import * as Schema from "effect/Schema";

import { modelSchema } from "../internal/model-schema.ts";
import { recordByKey } from "../key.ts";
import { FlagSchema } from "./flag.ts";
import { SegmentSchema } from "./segment.ts";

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
