import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";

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

/** Loads the code of the other pages in the background, once the first page works. So they open at once. */
export const loadOtherPages = Subscription.make(
  "LoadOtherPages",
  Effect.forEach(
    [LateFlagsPage, LateFlagAt, LateAssistantsPage, LateJumpSearch],
    ({ preload }) => Effect.promise(preload),
    { concurrency: 1, discard: true }
  ).pipe(Stream.fromEffectDrain)
);
