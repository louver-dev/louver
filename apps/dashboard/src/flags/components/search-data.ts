import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import type * as Query from "effect/ui/Query";

import { TellRetry } from "#dashboard/api/tell-retry.ts";
import {
  ProblemSchema,
  loadAgain,
  loadStatus,
} from "#dashboard/components/page-state/load.ts";
import { FindFlags } from "#dashboard/projects/queries/flags/find-flags.ts";
import { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { isFor } from "./search-target.ts";

const RetrySearch = loadAgain(
  "flags/RetrySearch",
  ListEnvironments,
  FindFlags,
  WatchVersion
);

/** Asks again for what the search shows. */
export const RefreshHits = loadAgain("flags/RefreshHits", FindFlags);

const isProblem = Schema.is(ProblemSchema);

/** What the search beside a page has loaded. */
export interface JumpData {
  readonly environments: Query.Result<typeof ListEnvironments>;
  readonly hits: Query.Result<typeof FindFlags>;
}

const hasNoEnvironment = ({ environments }: JumpData) =>
  AsyncResult.value(environments).pipe(Option.exists(Arr.isReadonlyArrayEmpty));

const jumpStatus = (loaded: JumpData) => {
  const { environments, hits } = loaded;

  if (hasNoEnvironment(loaded)) {
    return "ready";
  }

  return loadStatus(environments, hits);
};

/** Whether the search can show something: what it found, or a problem that no request is about to solve. */
export const isSettled = (loaded: JumpData) => {
  const { environments, hits } = loaded;
  const status = jumpStatus(loaded);

  return (
    status === "ready" ||
    (status !== "loading" && !environments.waiting && !hits.waiting)
  );
};

/** Why the search has no result for the text `query`. */
export const reasonFor = (
  i18n: Translator,
  loaded: JumpData,
  query: string
) => {
  if (hasNoEnvironment(loaded)) {
    return i18n.text("jump.noEnvironment");
  }

  const { environments, hits } = loaded;

  const status = jumpStatus({
    environments,
    hits: AsyncResult.isFailure(hits) ? AsyncResult.failure(hits.cause) : hits,
  });

  if (status !== "ready") {
    return i18n.text(`unavailable.${status}`);
  }

  return Option.exists(AsyncResult.value(hits), isFor(query))
    ? i18n.text("jump.none", { query: Str.trim(query) })
    : i18n.text("unavailable.loading");
};

/** The commands that load everything again when the person opens the search, if it has a problem. */
export const retryAfterProblem = (loaded: JumpData) =>
  isProblem(jumpStatus(loaded)) ? [RetrySearch.make(), TellRetry.make()] : [];
