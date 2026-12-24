import type { ServedFlags } from "@louver/core/evaluation";
import * as Schema from "effect/Schema";

import { recordByKey } from "../key.ts";
import { modelSchema } from "../ruleset/model-schema.ts";

export const ServedFlagsSchema = modelSchema<ServedFlags>()(
  Schema.Struct({ flags: recordByKey(Schema.Json) })
);
