import { configOfSegment } from "#dashboard/flag-config/drafts/segment-config.ts";
import {
  restoredSegment,
  segmentVersions,
} from "#dashboard/flag-config/drafts/segment-versions.ts";
import {
  historyOf,
  withEarlier,
} from "#dashboard/flags/history/flag-history.ts";

const nobody = configOfSegment({ excluded: [], included: [], rules: [] });

/** Who changed what about the members of a segment in an environment. */
export const SegmentHistory = historyOf({
  compare: (versions) => withEarlier(segmentVersions(versions), nobody),
  name: "SegmentHistory",
  restore: restoredSegment,
});
