import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Query from "effect/ui/Query";

import { shownPage, shownStatus } from "#dashboard/api/shown-page.ts";
import {
  loadAgain,
  loadStatus,
} from "#dashboard/components/page-state/load.ts";
import type { questionOf } from "#dashboard/domain/flag-question.ts";
import type { CurrentTime } from "#dashboard/flags/queries/current-time.ts";
import { environmentAt } from "#dashboard/projects/environment-at.ts";
import { FindOptions } from "#dashboard/projects/queries/find-options.ts";
import { ListEnvironments } from "#dashboard/projects/queries/list-environments.ts";
import { ListFlags } from "#dashboard/projects/queries/list-flags.ts";
import { WatchVersion } from "#dashboard/projects/queries/watch-version.ts";
import type { AppRoute } from "#dashboard/routes.ts";

/** What the page with the flag list has loaded. `current` answers the question of the address, and `held` is the last answer that arrived. */
export interface LoadedFlags {
  readonly current: Query.Result<typeof ListFlags>;
  readonly environments: Query.Result<typeof ListEnvironments>;
  readonly held: Query.Result<typeof ListFlags>;
  readonly now: Query.Result<typeof CurrentTime>;
  readonly version: Query.Result<typeof WatchVersion>;
}

const openAnswer = (hasFailed: boolean) => (hasFailed ? "failed" : "waiting");

/** Loads everything again, after a problem. */
export const RetryFlags = loadAgain(
  "flags/RetryFlags",
  ListEnvironments,
  ListFlags,
  WatchVersion
);

/** Loads what a new version of the project can change. */
export const RefreshFlags = loadAgain(
  "flags/RefreshFlags",
  ListFlags,
  FindOptions
);

/** The environment in the address of the list, if the project has it. */
export const environmentIn = (
  { environments }: Pick<LoadedFlags, "environments">,
  { search: { env } }: ReturnType<typeof AppRoute.Flags>
) =>
  AsyncResult.value(environments).pipe(
    Option.flatMap((known) => environmentAt(known, env))
  );

/** Whether the page has something to show. Without the environment there are no flags to wait for. */
export const flagsStatus = (
  loaded: LoadedFlags,
  route: ReturnType<typeof AppRoute.Flags>
) => {
  const around = loadStatus(loaded.environments, loaded.now);

  return around === "ready" && Option.isSome(environmentIn(loaded, route))
    ? shownStatus(loaded)
    : around;
};

const isLost = ({ version }: LoadedFlags) =>
  !AsyncResult.isInitial(version) && version.waiting;

/** What the page shows, whether that can be old, and how far it is with the question of its address. */
export const answerTo = (
  question: ReturnType<typeof questionOf>,
  loaded: LoadedFlags
) => {
  const shown = shownPage(loaded);
  const hasFailed = AsyncResult.isFailure(loaded.current);

  const isAnswered = Option.exists(shown, (page) =>
    Equal.equals(page.question, question)
  );

  return {
    answer: isAnswered ? "answered" : openAnswer(hasFailed),
    isOld: Option.isSome(shown) && (hasFailed || isLost(loaded)),
    page: Option.getOrUndefined(shown),
  } as const;
};
