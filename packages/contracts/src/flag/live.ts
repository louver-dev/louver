import * as Schema from "effect/Schema";

import { FlagIdSchema } from "../id.ts";
import { FlagOverviewSchema } from "./overview.ts";

const flags = Schema.Array(FlagOverviewSchema);

/** What the live stream of a project sends. `Snapshot` comes first and has all flags: forget everything that you know from an earlier stream. `Changed` has the flags that are new or different, in full, and the ids of the deleted flags. Every 15 seconds comes a `Changed`, even if it is empty: if you get nothing for longer, connect again. */
export const LiveFlagsSchema = Schema.TaggedUnion({
  Changed: { deleted: Schema.Array(FlagIdSchema), flags },
  Snapshot: { flags },
});
