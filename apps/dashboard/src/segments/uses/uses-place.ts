import { EntityKeySchema } from "@louver/contracts/key";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import type * as Query from "effect/ui/Query";

import type { FindUses } from "./find-uses.ts";

/** A segment in an environment, whose uses a component shows. */
export const UsesPlaceSchema = Schema.Struct({
  environment: EnvironmentSchema,
  projectKey: EntityKeySchema,
  segmentId: SegmentIdSchema,
});

/** Asks `FindUses` for the first `rows` flags that use the segment there. */
export const usesQuestion = (
  { environment, segmentId }: typeof UsesPlaceSchema.Type,
  { onlyOn, rows }: { readonly onlyOn: boolean; readonly rows: number }
) => ({
  environmentId: environment.id,
  projectId: environment.projectId,
  onlyOn,
  rows,
  segmentId,
});

/** The answer to `usesQuestion`, or nothing if no flag uses the segment there. */
export const usesFound = (uses: Query.Result<typeof FindUses>) =>
  AsyncResult.value(uses).pipe(
    Option.flatMap(({ places }) => Arr.head(places))
  );
