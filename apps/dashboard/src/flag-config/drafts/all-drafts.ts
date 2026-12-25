import type { FlagConfigRefSchema } from "@louver/contracts/flag/config";
import * as Schema from "effect/Schema";

import { DraftEntrySchema } from "./draft-entry.ts";

/** The drafts of every flag, by the project, the flag and the environment. */
export const AllDraftsSchema = Schema.Record(Schema.String, DraftEntrySchema);

/** An environment of a flag. */
export type DraftPlace = typeof FlagConfigRefSchema.Type;
