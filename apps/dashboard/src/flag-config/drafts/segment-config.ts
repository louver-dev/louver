import type { CurrentConfigSchema } from "@louver/contracts/flag/config";
import type { CurrentSegmentConfigSchema } from "@louver/contracts/segment/config";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Segment } from "@louver/core/ruleset/segment";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";

import { inLists, membership } from "../targets/membership.ts";
import { idOfTarget, targetsOf } from "../targets/targets.ts";
import type { DraftEntry } from "./draft-entry.ts";
import { nameRules } from "./rule-names.ts";

const { excluded, included } = membership;

/**
 * A segment as the configuration of a flag that says who belongs to it, so that both have the same
 * drafts and the same editor. The names of its rules are only their places, until `nameRules` gives
 * them better ones.
 */
export const configOfSegment = (segment: Segment) =>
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
      Arr.dedupeWith((one, other) => idOfTarget(one) === idOfTarget(other)),
      inLists
    ),
  }) satisfies FlagConfig;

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

/** The segment that a page has loaded, with the names that the draft of the person has for its rules. */
export const loadedSegment = (
  { config, revision }: typeof CurrentSegmentConfigSchema.Type,
  { draft, newest, running, unanswered }: DraftEntry
) =>
  nameRules(
    { config: configOfSegment(config), revision },
    {
      seen: [
        ...Option.toArray(newest),
        ...draft.pipe(
          Option.map(({ base }) => base),
          Option.toArray
        ),
      ],
      sent: Arr.map(
        [...Option.toArray(running), ...unanswered],
        ({ result }) => result
      ),
    }
  );

/** The versions of a segment, the newest first, with the names that the rules of `current` have. So two versions show what changed between them. */
export const segmentVersions = <V extends typeof CurrentConfigSchema.Type>(
  versions: readonly V[],
  current: typeof CurrentConfigSchema.Type
) =>
  Arr.reduce(versions, Arr.empty<V>(), (named, version) => [
    ...named,
    nameRules(version, {
      seen: [...Option.toArray(Arr.last(named)), current],
      sent: [],
    }),
  ]);
