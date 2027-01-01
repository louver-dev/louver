import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Component from "effect/ui/Component";
import * as Subscription from "effect/ui/Subscription";

import { Refusal, SessionNews } from "#dashboard/api/session-news.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import {
  AccessNews,
  ProjectAccessSchema,
  hearAccess,
} from "#dashboard/domain/project-access.ts";
import { staleProjects } from "#dashboard/projects/queries/projects/stale-projects.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";

const CheckAccess = loadAgain(
  "projects/CheckAccess",
  GetCurrentUser,
  ...staleProjects()
);

const hearRefusedProjects = Subscription.make(
  "HearRefusedProjects",
  Effect.map(SessionNews, ({ refused }) =>
    refused.pipe(
      Stream.filter(Refusal.guards.Project),
      Stream.mapEffect(({ projectId }) =>
        Effect.map(Clock.currentTimeMillis, (at) =>
          AccessNews.RefusedProject({ at, projectId })
        )
      )
    )
  ).pipe(Stream.unwrap)
);

/**
 * Hears of every project that the server refuses, on any call or connection, and then asks again who
 * is signed in and which projects they see. While `accessOf` says that a project `isClosed`, show
 * nothing of it. So a page and its queries do not have to look for the end of the access themselves.
 * Send `ArrivedProjects` for every answer that has projects, also for one that the tab had already when
 * the page opened, `MissedProject` when the server says that a project is missing which the person has
 * seen since they came to it, and `PressedRetry` when the person tries again.
 */
export const Access = Component.define({
  message: AccessNews,
  model: Schema.Struct({ projects: ProjectAccessSchema }),
  name: "Access",
  restore: false,
  shares: {
    receives: ["ArrivedProjects", "MissedProject", "PressedRetry"],
    value: ({ model }) => model.projects,
  },
}).make({
  init: () => ({ projects: {} }),
  subscriptions: () => [hearRefusedProjects],
  update: (state, news) => {
    const next = state.set({
      projects: hearAccess(state.model.projects, news),
    });

    return AccessNews.guards.RefusedProject(news)
      ? next.run(CheckAccess.make())
      : next;
  },
});
