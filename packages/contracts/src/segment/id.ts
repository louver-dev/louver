import * as Schema from "effect/Schema";

import { UuidSchema } from "#contracts/internal/uuid.ts";

export const SegmentIdSchema = UuidSchema.pipe(Schema.brand("SegmentId"));
