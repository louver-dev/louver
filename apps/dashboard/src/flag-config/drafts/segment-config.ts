import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Segment } from "@louver/core/ruleset/segment";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";

import {
  inLists,
  targetsById,
  targetsOf,
} from "#dashboard/flag-config/targets/lists.ts";
import { membership } from "#dashboard/flag-config/targets/membership.ts";

const { excluded, included } = membership;

/**
 * A segment as the configuration of a flag that says who belongs to it, so that both have the same
 * drafts and the same editor. The names of its rules are only their places, until `loadedSegment`
 * gives them better ones.
 */
export const configOfSegment = Fn.memoize(
  (segment: Segment) =>
    ({
      fallthrough: { type: "variant", variant: excluded },
      offVariant: excluded,
      on: true,
      rules: Arr.map(segment.rules, ({ conditions }, index) => ({
        conditions,
        id: `${index + 1}`,
        serve: { type: "variant" as const, variant: included },
      })),
      targets: Fn.pipe(
        targetsOf({
          targets: [
            ...Arr.map(segment.excluded, (list) => ({
              ...list,
              variant: excluded,
            })),
            ...Arr.map(segment.included, (list) => ({
              ...list,
              variant: included,
            })),
          ],
        }),
        (targets) => Arr.fromIterable(targetsById(targets).values()),
        inLists
      ),
    }) satisfies FlagConfig
);

const listsWith = ({ targets }: FlagConfig, variant: string) =>
  Arr.map(
    Arr.filter(targets, (target) => target.variant === variant),
    ({ keys, kind }) => ({ keys, kind })
  );

/** What the server gets for a segment that `configOfSegment` made, or that a person changed after that. */
export const segmentOfConfig = (config: FlagConfig) =>
  ({
    excluded: listsWith(config, excluded),
    included: listsWith(config, included),
    rules: Arr.map(config.rules, ({ conditions }) => ({
      conditions: Arr.filter(
        conditions,
        (condition) => condition.type === "attribute"
      ),
    })),
  }) satisfies Segment;
