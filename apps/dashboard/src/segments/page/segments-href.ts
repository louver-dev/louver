import type { EntityKey } from "@louver/contracts/key";
import * as Option from "effect/Option";

import type { VisitsSchema } from "#dashboard/flags/visits.ts";
import { AppRoute } from "#dashboard/routes.ts";

/** The address that leads from a segment back to the list with its search, in the environment `env`. */
export const segmentsHref = (
  { segments: last }: typeof VisitsSchema.Type,
  options: {
    readonly env?: EntityKey | undefined;
    readonly projectKey: EntityKey;
  }
) => {
  const { env, projectKey } = options;

  const query = last.pipe(
    Option.filter((list) => list.projectKey === projectKey),
    Option.match({ onNone: () => "", onSome: (list) => list.query })
  );

  return AppRoute.Segments.href({
    params: { projectKey },
    search: env === undefined ? { query } : { env, query },
  });
};
