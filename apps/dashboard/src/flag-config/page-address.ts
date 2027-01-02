import type { EntityKey } from "@louver/contracts/key";
import * as Struct from "effect/Struct";

import { AppRoute } from "#dashboard/routes.ts";

/** The page of a flag, and the page of a segment. Both have an editor and a history for each environment. */
export const ItemRoute = AppRoute.subset(["Flag", "Segment"]);

/** The address of the history in the environment `env`. It begins at `revision`, or at the newest version. */
export const historyHref = (
  route: typeof ItemRoute.Type,
  options: {
    readonly env: EntityKey;
    readonly revision?: number | undefined;
  }
) => {
  const { env, revision } = options;

  const newest = { env, view: "history" as const };
  const search = revision === undefined ? newest : { ...newest, revision };

  return ItemRoute.match(route, {
    Flag: ({ params }) => AppRoute.Flag.href({ params, search }),
    Segment: ({ params }) => AppRoute.Segment.href({ params, search }),
  });
};

/** The address of the same page in the environment `env`. It leaves the revision out, because the same number is another version there. */
export const environmentHref = (route: typeof ItemRoute.Type, env: EntityKey) =>
  ItemRoute.match(route, {
    Flag: ({ params, search }) =>
      AppRoute.Flag.href({
        params,
        search: { ...Struct.omit(search, ["revision"]), env },
      }),
    Segment: ({ params, search }) =>
      AppRoute.Segment.href({
        params,
        search: { ...Struct.omit(search, ["revision"]), env },
      }),
  });

/** The editor on the same page, in the same environment. */
export const editorRoute = (route: typeof ItemRoute.Type) =>
  ItemRoute.match(route, {
    Flag: ({ params, search }) =>
      AppRoute.Flag({ params, search: Struct.pick(search, ["env"]) }),
    Segment: ({ params, search }) =>
      AppRoute.Segment({ params, search: Struct.pick(search, ["env"]) }),
  });
