import { lateComponent } from "../../components/page-state/late-component.ts";

/** The page of a flag, whose code comes when a person opens one. */
export const LateFlagAt = lateComponent(
  "FlagAt",
  () => import("../../flags/flag-view/flag-at.ts")
);
