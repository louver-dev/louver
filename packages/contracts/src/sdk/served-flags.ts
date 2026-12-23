import type { ServedFlags } from "@louver/core/evaluation";
import { Schema } from "effect";

import { recordByKey } from "#contracts/key.ts";
import { modelSchema } from "#contracts/model/model-schema.ts";

export const ServedFlagsSchema = modelSchema<ServedFlags>()(
  Schema.Struct({
    version: Schema.Natural,
    flags: recordByKey(Schema.Json),
  })
);
