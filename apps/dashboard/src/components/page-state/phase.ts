import * as Schema from "effect/Schema";

import type { LoadStatusSchema } from "./load.ts";

/**
 * What the visitor sees of a page state. `straightening` is the first part of a retry, so that a
 * fast error does not make the blades twitch. `opening` shows the page under the window.
 */
export const PhaseSchema = Schema.Literals([
  "failed",
  "gone",
  "loading",
  "opening",
  "retrying",
  "straightening",
]);

/** Whether the visitor waits for the data. */
export const isWaiting = Schema.is(
  Schema.Literals(["loading", "retrying", "straightening"])
);

const start = {
  busy: "failed",
  connection: "failed",
  loading: "loading",
  ready: "gone",
  server: "failed",
  unknown: "failed",
} satisfies Record<typeof LoadStatusSchema.Type, typeof PhaseSchema.Type>;

const afterReady = {
  failed: "gone",
  gone: "gone",
  loading: "gone",
  opening: "opening",
  retrying: "opening",
  straightening: "opening",
} satisfies Record<typeof PhaseSchema.Type, typeof PhaseSchema.Type>;

const afterLoading = {
  failed: "retrying",
  gone: "loading",
  loading: "loading",
  opening: "loading",
  retrying: "retrying",
  straightening: "straightening",
} satisfies Record<typeof PhaseSchema.Type, typeof PhaseSchema.Type>;

/** The phase of a page that starts with this status. */
export const firstPhase = (status: typeof LoadStatusSchema.Type) =>
  start[status];

/** The phase after a change of the status. An error during `straightening` shows when that part is over. */
export const nextPhase = (
  phase: typeof PhaseSchema.Type,
  status: typeof LoadStatusSchema.Type
) => {
  if (status === "ready") {
    return afterReady[phase];
  }

  if (status === "loading") {
    return afterLoading[phase];
  }

  return phase === "straightening" ? phase : "failed";
};
