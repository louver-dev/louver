import type { ServedUpdate } from "@louver/core/evaluation";
import * as Schema from "effect/Schema";

import { modelSchema } from "#contracts/internal/model-schema.ts";
import { recordByKey } from "#contracts/key.ts";

export const ServedUpdateSchema = modelSchema<ServedUpdate>()(
  Schema.Struct({
    flags: recordByKey(Schema.Json),
    removed: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  })
);
