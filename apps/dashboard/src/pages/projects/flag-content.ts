import type { ProjectSchema } from "@louver/contracts/project/project";
import type { UserSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";

import type { CurrentTime } from "#dashboard/api/current-time.ts";
import { unasked } from "#dashboard/api/known-items.ts";
import { ConnectionNotice } from "#dashboard/components/connection-notice.ts";
import { guardedPage } from "#dashboard/components/page-state/guarded-page.ts";
import type { GuardOptions } from "#dashboard/components/page-state/guarded-page.ts";
import { loadStatus } from "#dashboard/components/page-state/load.ts";
import { NoEnvironment } from "#dashboard/flags/components/no-environment.ts";
import { CheckedDrafts } from "#dashboard/flags/drafts/checked-drafts.ts";
import { FlagAt } from "#dashboard/flags/flag-view/flag-at.ts";
import { searchInEnvironment } from "#dashboard/flags/history/linked-revision.ts";
import {
  answerStatus,
  flagStatus,
  knownFlag,
} from "#dashboard/flags/queries/own-flag.ts";
import type { LoadedFlag } from "#dashboard/flags/queries/own-flag.ts";
import { InEnvironment } from "#dashboard/projects/components/in-environment.ts";
import {
  KeptCurrent,
  KeptEnvironments,
} from "#dashboard/projects/components/kept-current.ts";
import type { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import type { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import type { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { AppRoute } from "#dashboard/routes.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

interface LoadedPage extends LoadedFlag {
  readonly environments: Query.Result<typeof ListEnvironments>;
  readonly now: Query.Result<typeof CurrentTime>;
}

/** Whether the page of a flag has everything that it needs to show. */
export const pageStatus = (loaded: LoadedPage) => {
  const around = loadStatus(loaded.environments, loaded.now);

  return around === "ready" ? flagStatus(loaded) : around;
};

/** What stands in `FlagPage` when the flag and the environments are there. */
export const FlagContent = <M>(
  html: Html.H<M>,
  options: {
    readonly guard: GuardOptions<M>;
    readonly i18n: Translator;
    readonly loaded: LoadedPage & {
      readonly people: Query.Result<typeof ListPeople>;
      readonly version: Query.Result<typeof WatchVersion>;
    };
    /** The person deleted the flag. */
    readonly onDeleted: M;
    /** Somebody created or deleted an environment since they loaded. */
    readonly onOtherEnvironments: M;
    /** The project has changed since the last answer. */
    readonly onOutdated: M;
    readonly project: typeof ProjectSchema.Type;
    readonly route: ReturnType<typeof AppRoute.Flag>;
    readonly user: typeof UserSchema.Type;
  }
) => {
  const { guard, i18n, loaded, onDeleted, onOutdated, project, route, user } =
    options;

  const { params, search } = route;
  const { flag, people, version } = loaded;

  const isLost =
    AsyncResult.isFailure(flag) ||
    (!AsyncResult.isInitial(version) && version.waiting);

  return Option.all({
    answer: knownFlag(loaded),
    environments: AsyncResult.value(loaded.environments),
    now: AsyncResult.value(loaded.now),
  }).pipe(
    Option.map(({ answer, environments, now }) => [
      InEnvironment(html, {
        environments,
        env: search.env,
        hrefOf: (env) =>
          AppRoute.Flag.href({
            params,
            search: searchInEnvironment(search, env),
          }),
        none: () => NoEnvironment(html, { i18n, project }),
        page: (environment) =>
          guardedPage(
            html,
            FlagAt(html, {
              onEmit: {
                DeletedFlag: () => onDeleted,
                PressedLoad: () => onOutdated,
              },
              props: {
                flag: Predicate.isTagged(answer, "Flag")
                  ? answer.flag
                  : undefined,
                people: AsyncResult.value(people).pipe(
                  Option.getOrElse(() => [])
                ),
                status: answerStatus(flag),
                environment,
                environments,
                now,
                route,
                user,
              },
            }),
            guard
          ),
      }),
      ConnectionNotice(html, {
        i18n,
        isLost: isLost && answer.version !== unasked,
      }),
      KeptEnvironments(html, {
        environments: loaded.environments,
        onOutdated: options.onOtherEnvironments,
        places: Predicate.isTagged(answer, "Flag")
          ? answer.flag.environments
          : undefined,
      }),
      KeptCurrent(html, { onOutdated, newest: version, shown: flag }),
      CheckedDrafts(html, {
        props: {
          projectId: project.id,
          version: AsyncResult.value(version).pipe(Option.getOrUndefined)
            ?.version,
        },
      }),
    ]),
    Option.getOrUndefined
  );
};
