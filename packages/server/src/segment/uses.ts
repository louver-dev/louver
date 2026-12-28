import type { FlagIdSchema, ProjectId } from "@louver/contracts/id";
import { SegmentInUse } from "@louver/contracts/segment/segment";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Order from "effect/Order";

import type {
  CurrentRevisions,
  SavedConfig,
} from "../ruleset/current-revisions.ts";
import {
  currentRevisionsReader,
  savedFlags,
} from "../ruleset/current-revisions.ts";
import { environmentsReader } from "../ruleset/served-environments.ts";

const segmentsIn = ({ rules }: FlagConfig) =>
  new Set(
    Arr.flatMap(rules, ({ conditions }) =>
      Arr.flatMap(conditions, (condition) =>
        condition.type === "segment" ? [condition.segment] : []
      )
    )
  );

const useOf = ({
  config,
  environmentId,
  id: flagId,
}: SavedConfig<typeof FlagIdSchema.Type, FlagConfig>) => {
  const segments = segmentsIn(config);

  return segments.size === 0
    ? undefined
    : { segments: [...segments], use: { environmentId, flagId } };
};

/** Reads which segments the current rules of the flags in a project use. */
export const segmentUsesReader = currentRevisionsReader(savedFlags, useOf);

const inOrder = Order.Struct({
  flagId: Order.String,
  environmentId: Order.String,
});

/** The flags that use each segment, by the key of the segment. */
export const usesBySegment = (
  revisions: CurrentRevisions<ReturnType<typeof useOf>>
) => {
  const uses = Arr.flatMap([...revisions.values()], ({ byId }) =>
    Arr.flatMap([...byId.values()], ({ value }) =>
      value === undefined
        ? []
        : Arr.map(value.segments, (segment) => ({ segment, use: value.use }))
    )
  );

  const bySegment = Map.groupBy(uses, ({ segment }) => segment);

  return (key: string) =>
    Arr.sort(
      Arr.map(bySegment.get(key) ?? [], ({ use }) => use),
      inOrder
    );
};

/** Creates a check that fails with `SegmentInUse` if the current rules of a flag use a segment. Run it in the transaction that deletes the segment. */
export const unusedSegmentCheck = Effect.gen(function* () {
  const readEnvironments = yield* environmentsReader;
  const readUses = yield* segmentUsesReader;

  return Effect.fnUntraced(function* (projectId: ProjectId, key: string) {
    const environments = yield* readEnvironments(projectId);
    const revisions = yield* readUses({ environments, projectId });
    const uses = usesBySegment(revisions)(key);

    return yield* uses.length === 0 ? Effect.void : new SegmentInUse({ uses });
  });
});
