import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import type { ManagementError } from "../refused.ts";
import { refuse } from "../refused.ts";

export const before = Schema.optionalKey(
  Schema.Natural.annotate({
    description:
      "Returns only revisions lower than this one. To get older entries, pass the lowest revision that you have. If that is above 1, there are older entries, even if the list is short.",
  })
);

/**
 * Reads the history of a flag or a segment for a tool.
 *
 * @param history - The call of `Management` that reads the history.
 * @param page - Which page to read. Without `before`, it is the newest one.
 * @returns The revisions, or a `Refused` for the assistant.
 */
export const readHistory = <Ref, Revision>(
  history: (
    input: Ref & { readonly before: number }
  ) => Effect.Effect<readonly Revision[], ManagementError>,
  page: {
    readonly before?: number | undefined;
    readonly project: string;
    readonly ref: Ref;
  }
) =>
  history({
    ...page.ref,
    before: page.before ?? Number.MAX_SAFE_INTEGER,
  }).pipe(
    Effect.mapBoth({
      onFailure: refuse(page.project),
      onSuccess: (revisions) => ({ revisions }),
    })
  );
