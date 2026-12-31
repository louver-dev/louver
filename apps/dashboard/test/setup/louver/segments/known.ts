import { EntityKeySchema } from "@louver/contracts/key";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Str from "effect/String";

import { kiosk } from "#test/setup/kiosk.ts";

/** A segment of Kiosk. `number` makes its id, and also its key and its name if you do not pass them. */
export const segmentOf = (
  number: number,
  details: Partial<typeof ProjectSegmentSchema.Type> = {}
) => {
  const place = Str.padStart(12, "0")(`${300 + number}`);

  return ProjectSegmentSchema.make({
    createdAt: kiosk.createdAt,
    description: DescriptionSchema.make(""),
    id: SegmentIdSchema.make(`019c0000-0000-7000-8000-${place}`),
    key: EntityKeySchema.make(`segment-${number}`),
    name: NameSchema.make(`Segment ${number}`),
    projectId: kiosk.id,
    revision: 1,
    ...details,
  });
};

/** The first segment, which everybody has at the start. */
export const beta = segmentOf(1, {
  key: EntityKeySchema.make("beta"),
  name: NameSchema.make("Beta testers"),
});
