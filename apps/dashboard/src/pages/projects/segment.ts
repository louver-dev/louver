import { lateComponent } from "../../components/page-state/late-component.ts";

/** The page of a segment, whose code comes when a person opens one. */
export const LateSegmentAt = lateComponent(
  "SegmentAt",
  () => import("../../segments/page/segment-at.ts")
);
