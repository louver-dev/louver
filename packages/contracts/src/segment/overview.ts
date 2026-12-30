import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { EnvironmentIdSchema } from "#contracts/id.ts";

import { SegmentRevisionSchema } from "./config.ts";
import { ProjectSegmentSchema, SegmentInUse } from "./segment.ts";

/** A segment with who is in it in each environment of its project. `included` and `excluded` count each key once, and a key that is both only as excluded. `rules` counts rules. If nobody has configured the segment in an environment, `revision` is 0 and `lastChange` is missing. `uses` has each flag whose current rules use the segment, once per environment. */
export const SegmentOverviewSchema = Schema.Struct({
  ...ProjectSegmentSchema.fields,
  environments: Schema.Array(
    Schema.Struct({
      environmentId: EnvironmentIdSchema,
      revision: Schema.Natural,
      included: Schema.Natural,
      excluded: Schema.Natural,
      rules: Schema.Natural,
      lastChange: Schema.optionalKey(
        Schema.Struct(
          Struct.pick(SegmentRevisionSchema.fields, ["actorId", "createdAt"])
        )
      ),
    })
  ),
  uses: SegmentInUse.fields.uses,
});
