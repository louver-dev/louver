import type { ProjectId } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import type * as Query from "effect/ui/Query";

import { allowedList, isRefused } from "../../api/known-items.ts";
import {
  ProblemSchema,
  loadAgain,
  loadStatus,
} from "../../components/page-state/load.ts";
import { ListEnvironments } from "../../projects/queries/list-environments.ts";
import { WatchVersion } from "../../projects/queries/watch-version.ts";
import type { Translator } from "../../texts/i18n.ts";
import { FindFlags } from "../queries/find-flags.ts";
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
  readonly version: Query.Result<typeof WatchVersion>;
}

const hasNoEnvironment = ({ environments }: JumpData) =>
  AsyncResult.value(environments).pipe(Option.exists(Arr.isReadonlyArrayEmpty));

const jumpStatus = (loaded: JumpData) => {
  const { environments, hits, version } = loaded;

  if (hasNoEnvironment(loaded)) {
    return "ready";
  }

  return isRefused(version)
    ? loadStatus(environments, allowedList(version))
    : loadStatus(environments, allowedList(hits));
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

/** What the server found last, also for an earlier text, unless it refuses the project now. */
export const foundIn = (loaded: JumpData, wanted: ProjectId) =>
  isRefused(loaded.version)
    ? Option.none()
    : loaded.hits.pipe(
        allowedList,
        AsyncResult.value,
        Option.filter(({ projectId }) => projectId === wanted)
      );

/** Why the search has no result for the text `query`. */
export const reasonFor = (
  i18n: Translator,
  loaded: JumpData,
  query: string
) => {
  if (hasNoEnvironment(loaded)) {
    return i18n.text("jump.noEnvironment");
  }

  const { environments, hits, version } = loaded;

  const status = jumpStatus({
    environments,
    version,
    hits: AsyncResult.isFailure(hits) ? AsyncResult.failure(hits.cause) : hits,
  });

  if (status !== "ready") {
    return i18n.text(`unavailable.${status}`);
  }

  return Option.exists(AsyncResult.value(hits), isFor(query))
    ? i18n.text("jump.none", { query: Str.trim(query) })
    : i18n.text("unavailable.loading");
};

/** The commands that load everything again, if the search has a problem. */
export const retryAfterProblem = (loaded: JumpData) =>
  isProblem(jumpStatus(loaded)) ? [RetrySearch.make()] : [];
