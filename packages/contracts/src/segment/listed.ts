import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { SegmentOverviewSchema } from "./overview.ts";

const {
  environments: { value: InEnvironmentSchema },
  ...fields
} = Struct.omit(SegmentOverviewSchema.fields, ["uses"]);

/** A segment as `SegmentOverviewSchema` describes it, but for each environment `uses` only counts the flags whose current rules use the segment there. */
export const ListedSegmentSchema = Schema.Struct({
  ...fields,
  environments: Schema.Array(
    Schema.Struct({ ...InEnvironmentSchema.fields, uses: Schema.Natural })
  ),
});
