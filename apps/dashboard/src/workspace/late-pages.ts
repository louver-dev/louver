import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Router from "effect/ui/Router";

import { lateComponent } from "../components/page-state/late-component.ts";
import { LateFlagAt } from "../pages/projects/flag.ts";
import { AppRoute } from "../routes.ts";

export const LateAssistantsPage = lateComponent(
  "AssistantsPage",
  () => import("../pages/assistants.ts")
);

export const LateFlagsPage = lateComponent(
  "FlagsPage",
  () => import("../pages/projects/flags.ts")
);

export const LateJumpSearch = lateComponent(
  "JumpSearch",
  () => import("../flags/components/jump-search.ts")
);

const lateTags = ["Assistants", "Flag", "Flags", "Home"] as const;
const LateRoute = AppRoute.subset(lateTags);
const isLate = AppRoute.isAnyOf(lateTags);

const codeOf = LateRoute.match({
  Assistants: () => [LateAssistantsPage.preload, LateJumpSearch.preload],
  Flag: () => [
    LateFlagsPage.preload,
    LateFlagAt.preload,
    LateJumpSearch.preload,
  ],
  Flags: () => [LateFlagsPage.preload],
  Home: () => [LateFlagsPage.preload],
});

/** Loads the code for the page at `route`, before the page shows. It never fails: a page without its code says so itself. */
export const loadPage = Effect.fnUntraced(function* (
  route: typeof AppRoute.Type
) {
  if (isLate(route)) {
    yield* Effect.forEach(codeOf(route), (load) => Effect.promise(load), {
      concurrency: "unbounded",
      discard: true,
    });
  }
});

const prefetch = (route: typeof LateRoute.Type) => {
  Arr.forEach(codeOf(route), (load) => {
    void load();
  });

  return [];
};

/** Loads the code of a page as soon as a person points at a link to it. */
export const prefetchPages = Router.prefetch(LateRoute, {
  Assistants: prefetch,
  Flag: prefetch,
  Flags: prefetch,
  Home: prefetch,
});
