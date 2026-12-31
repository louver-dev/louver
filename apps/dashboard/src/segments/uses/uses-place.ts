import type { UsesQuestionSchema } from "@louver/contracts/flag/list/segment-uses";
import { EntityKeySchema } from "@louver/contracts/key";
import { queryOf } from "@louver/contracts/list/question";
import { isSearch } from "@louver/contracts/list/search";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import type * as Query from "effect/ui/Query";

import type { FindUses } from "#dashboard/projects/queries/segments/find-uses.ts";

/** A segment in an environment, whose uses a component shows. */
export const UsesPlaceSchema = Schema.Struct({
  environment: EnvironmentSchema,
  projectKey: EntityKeySchema,
  segmentId: SegmentIdSchema,
});

/** What the flags of a segment are searched for when a person typed this text. It is empty if it searches for nothing. */
export const usesSearch = (typed = "") => {
  const query = queryOf(typed);

  return isSearch(query) ? query : "";
};

/** Asks `FindUses` for the first `rows` flags that use the segment there and that the search `typed` finds. */
export const usesQuestion = (
  { environment, segmentId }: typeof UsesPlaceSchema.Type,
  {
    onlyOn,
    rows,
    typed,
  }: {
    readonly onlyOn: boolean;
    readonly rows: number;
    readonly typed?: string | undefined;
  }
) => {
  const query = usesSearch(typed);

  const question: typeof UsesQuestionSchema.Type = {
    environmentId: environment.id,
    projectId: environment.projectId,
    onlyOn,
    rows,
    segmentId,
  };

  return Str.isEmpty(query) ? question : { ...question, query };
};

/** The answer to `usesQuestion`, or nothing if no flag uses the segment there. */
export const usesFound = (uses: Query.Result<typeof FindUses>) =>
  AsyncResult.value(uses).pipe(
    Option.flatMap(({ places }) => Arr.head(places))
  );
