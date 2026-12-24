import * as Schema from "effect/Schema";

import { UuidSchema } from "../internal/uuid.ts";

export const SegmentIdSchema = UuidSchema.pipe(Schema.brand("SegmentId"));
