import type { EntityKey } from "@louver/contracts/key";
import * as Struct from "effect/Struct";

import { AppRoute } from "#dashboard/routes.ts";

/** The pages that have a history. */
export const HistoryRoute = AppRoute.subset(["Flag", "Segment"]);

/** The address of the history in the environment `env`. It begins at `revision`, or at the newest version. */
export const historyHref = (
  route: typeof HistoryRoute.Type,
  options: {
    readonly env: EntityKey;
    readonly revision?: number | undefined;
  }
) => {
  const { env, revision } = options;

  const newest = { env, view: "history" as const };
  const search = revision === undefined ? newest : { ...newest, revision };

  return HistoryRoute.match(route, {
    Flag: ({ params }) => AppRoute.Flag.href({ params, search }),
    Segment: ({ params }) => AppRoute.Segment.href({ params, search }),
  });
};

/** What the address keeps in another environment. The same number is another version there. */
export const searchInEnvironment = <
  S extends (typeof HistoryRoute.Type)["search"],
>(
  search: S,
  env: EntityKey
) => ({ ...Struct.omit(search, ["revision"]), env });
