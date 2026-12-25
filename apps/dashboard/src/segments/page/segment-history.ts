import { configOfSegment } from "../../flag-config/drafts/segment-config.ts";
import { segmentVersions } from "../../flag-config/drafts/segment-versions.ts";
import { historyOf, withEarlier } from "../../flags/history/flag-history.ts";

const nobody = configOfSegment({ excluded: [], included: [], rules: [] });

/** Who changed what about the members of a segment in an environment. */
export const SegmentHistory = historyOf({
  compare: (versions, { current }) =>
    withEarlier(segmentVersions(versions, current), nobody),
  name: "SegmentHistory",
});
