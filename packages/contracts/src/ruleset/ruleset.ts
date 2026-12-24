import type { Ruleset } from "@louver/core/ruleset/ruleset";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

import { modelSchema } from "../internal/model-schema.ts";
import { recordByKey } from "../key.ts";
import { FlagSchema } from "./flag.ts";
import { SegmentSchema } from "./segment.ts";

const usesKnownSegments = Schema.makeFilter<Ruleset>(({ flags, segments }) =>
  Fn.pipe(
    flags,
    Record.toEntries,
    Arr.flatMap(([key, { rules }]) =>
      Arr.flatMap(rules, ({ conditions }, rule) =>
        Arr.flatMap(conditions, (condition, index) =>
          condition.type === "segment" &&
          !Record.has(segments, condition.segment)
            ? [
                {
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
                },
              ]
            : []
        )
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
