import type { ServedFlags } from "@louver/core/evaluation";
import * as Schema from "effect/Schema";

import { modelSchema } from "../internal/model-schema.ts";
import { recordByKey } from "../key.ts";

export const ServedFlagsSchema = modelSchema<ServedFlags>()(
  Schema.Struct({ flags: recordByKey(Schema.Json) })
);
