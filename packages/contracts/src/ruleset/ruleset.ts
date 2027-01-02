import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type { RulesetUpdate } from "@louver/core/ruleset/update";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

import { modelSchema } from "#contracts/internal/model-schema.ts";
import { recordByKey } from "#contracts/key.ts";

import { FlagSchema } from "./flag.ts";
import { SegmentSchema } from "./segment.ts";

const findUnknownSegments = ({ flags, segments }: Ruleset) =>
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
  );

const RulesetFieldsSchema = Schema.Struct({
  version: Schema.Natural,
  flags: recordByKey(FlagSchema),
  segments: recordByKey(SegmentSchema),
});

export const RulesetSchema = modelSchema<Ruleset>()(
  RulesetFieldsSchema.check(Schema.makeFilter<Ruleset>(findUnknownSegments))
);

const KeysSchema = Schema.Array(Schema.String);

export const RulesetUpdateSchema = modelSchema<RulesetUpdate>()(
  Schema.Struct({
    ...RulesetFieldsSchema.fields,
    problem: Schema.optionalKey(Schema.String),
    removed: Schema.optionalKey(
      Schema.Struct({ flags: KeysSchema, segments: KeysSchema })
    ),
  }).check(
    Schema.makeFilter<RulesetUpdate>((update) =>
      update.removed === undefined ? findUnknownSegments(update) : []
    )
  )
);
