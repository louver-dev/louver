import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Serve } from "@louver/core/ruleset/serve";
import {
  flagWithoutKey,
  segmentWithoutKey,
} from "@louver/core/ruleset/without-key";
import { Database } from "@louver/db/database";
import { sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";

import { flagConfigStore } from "#server/flag/configs.ts";
import {
  savedFlags,
  savedSegments,
} from "#server/ruleset/current-revisions.ts";
import { segmentConfigStore } from "#server/segment/configs.ts";

import type { KeySource } from "./key-source.ts";
import { textsInJson } from "./key-text.ts";
import { otherIdsMaker } from "./rule-ids.ts";
import { savedVersions } from "./saved-versions.ts";

const variantsOf = (serve: Serve) =>
  serve.type === "variant"
    ? [serve.variant]
    : Arr.map(serve.split, ({ variant }) => variant);

const servedIn = ({ fallthrough, offVariant, rules, targets }: FlagConfig) => [
  offVariant,
  ...variantsOf(fallthrough),
  ...Arr.flatMap(rules, ({ serve }) => variantsOf(serve)),
  ...Arr.map(targets, ({ variant }) => variant),
];

/** All places that can have the key of a context: the versions of the flags and those of the segments. */
export const sourcesOfKeys = Effect.gen(function* () {
  const db = yield* Database;
  const otherIdsFor = yield* otherIdsMaker;
  const flagConfigs = yield* flagConfigStore;
  const segmentConfigs = yield* segmentConfigStore;
  const { flags, segments } = db.tables;

  const sources: readonly KeySource[] = yield* Effect.all(
    [
      savedVersions({
        cleanerFor: (unwanted) =>
          Effect.map(otherIdsFor(unwanted.key), (withOtherIds) => (config) => {
            const left = flagWithoutKey(config, unwanted);

            return { ...left, rules: withOtherIds(left.rules) };
          }),
        placesIn: (config) => ({
          ...Struct.pick(config, ["rules"]),
          lists: config.targets,
          variants: servedIn(config),
        }),
        save: (flagId, version) =>
          flagConfigs.save({ ...version, flagId }).pipe(Effect.orDie),
        tables: { ...savedFlags(db.tables), things: flags },
        texts: sql<string>`concat_ws(char(31), ${flags.key}, ${flags.name}, ${flags.description}, ${textsInJson(flags.tags)}, ${textsInJson(flags.variants)})`,
        type: "flag",
      }),
      savedVersions({
        cleanerFor: (unwanted) =>
          Effect.succeed((config) => segmentWithoutKey(config, unwanted)),
        placesIn: ({ excluded, included, rules }) => ({
          rules,
          lists: Arr.appendAll(included, excluded),
          variants: [],
        }),
        save: (segmentId, version) =>
          segmentConfigs.save({ ...version, segmentId }).pipe(Effect.orDie),
        tables: { ...savedSegments(db.tables), things: segments },
        texts: sql<string>`concat_ws(char(31), ${segments.key}, ${segments.name}, ${segments.description})`,
        type: "segment",
      }),
    ],
    { concurrency: 1 }
  );

  return sources;
});
