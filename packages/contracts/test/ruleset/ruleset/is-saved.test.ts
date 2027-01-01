import { assert, describe, it } from "@effect/vitest";
import { TagsSchema } from "@louver/contracts/flag/tags";
import { recordByKey } from "@louver/contracts/key";
import { FlagSchema } from "@louver/contracts/ruleset/flag";
import { RulesetSchema } from "@louver/contracts/ruleset/ruleset";
import { SegmentSchema } from "@louver/contracts/ruleset/segment";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import type { SavedFlags } from "@louver/core/saved";
import { isSaved } from "@louver/core/saved/is-saved";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

import { validRuleset } from "#test/setup/arbitraries.ts";
import { DamageSchema, damageTo } from "#test/setup/damage.ts";

const texts = { description: DescriptionSchema, name: NameSchema };

const keepChecks = { unsafePreserveChecks: true };

const SavedFlagSchema = FlagSchema.mapFields(
  (fields) => ({
    ...fields,
    ...texts,
    maintainer: DescriptionSchema,
    tags: TagsSchema,
  }),
  keepChecks
);

const SavedSegmentSchema = SegmentSchema.mapFields(
  (fields) => ({ ...fields, ...texts }),
  keepChecks
);

const SavedFlagsSchema = RulesetSchema.mapFields(
  ({ version }) => ({
    flags: recordByKey(SavedFlagSchema),
    format: Schema.Literal(1),
    sdkKeys: recordByKey(Schema.Never),
    segments: recordByKey(SavedSegmentSchema),
    version,
  }),
  keepChecks
);

const decode = Schema.decodeUnknownOption(SavedFlagsSchema, {
  onExcessProperty: "error",
});

const DetailsSchema = Schema.Struct({
  ...texts,
  maintainer: DescriptionSchema,
  tags: TagsSchema,
});

const isFine = (value: Schema.Json) => isSaved(value, Fn.constVoid);

describe("saved flags", () => {
  it.effect.prop(
    "are fine for core exactly when the schemas accept them",
    { damage: DamageSchema, details: DetailsSchema, ruleset: validRuleset },
    ({ damage, details, ruleset: { flags, segments, version } }) =>
      Effect.sync(() => {
        const { description, name } = details;

        const saved = {
          flags: Record.map(flags, (flag) => ({ ...flag, ...details })),
          format: 1,
          sdkKeys: {},
          segments: Record.map(segments, (segment) => ({
            ...segment,
            description,
            name,
          })),
          version,
        } satisfies SavedFlags;

        const damaged = damageTo(saved, damage);

        assert.isTrue(isFine(saved));

        assert.strictEqual(isFine(damaged), Option.isSome(decode(damaged)));
      }),
    { arbitrary: { runs: 1000 } }
  );
});
