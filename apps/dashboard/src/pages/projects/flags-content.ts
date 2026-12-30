import type { ProjectSchema } from "@louver/contracts/project/project";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { ConnectionNotice } from "../../components/connection-notice.ts";
import { guardedPage } from "../../components/page-state/guarded-page.ts";
import type { GuardOptions } from "../../components/page-state/guarded-page.ts";
import { questionOf } from "../../domain/flag-question.ts";
import { FlagList } from "../../flags/components/flag-list.ts";
import { NoEnvironment } from "../../flags/components/no-environment.ts";
import { CheckedDrafts } from "../../flags/drafts/checked-drafts.ts";
import { InEnvironment } from "../../projects/components/in-environment.ts";
import { KeptCurrent } from "../../projects/components/kept-current.ts";
import { AppRoute } from "../../routes.ts";
import type { Translator } from "../../texts/i18n.ts";
import { answerTo } from "./loaded-flags.ts";
import type { LoadedFlags } from "./loaded-flags.ts";

/** What stands in `FlagsPage` when the environments are there. The list shows nothing until it has flags, and keeps what the person had open. */
export const FlagsContent = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: {
    readonly create: C;
    readonly guard: GuardOptions<M>;
    readonly i18n: Translator;
    readonly loaded: LoadedFlags;
    /** The person came near the end of the flags on the page. */
    readonly onMore: M;
    /** The project has changed since the last answer. */
    readonly onOutdated: M;
    readonly project: typeof ProjectSchema.Type;
    readonly route: ReturnType<typeof AppRoute.Flags>;
  }
) => {
  const { create, guard, i18n, loaded, onMore, onOutdated, project, route } =
    options;

  const { params, search } = route;
  const { current, version } = loaded;

  return Option.all({
    environments: AsyncResult.value(loaded.environments),
    now: AsyncResult.value(loaded.now),
  }).pipe(
    Option.map(({ environments, now }) => [
      InEnvironment(html, {
        environments,
        env: search.env,
        hrefOf: (env) =>
          AppRoute.Flags.href({ params, search: { ...search, env } }),
        none: () =>
          NoEnvironment(html, {
            i18n,
            project,
            lead: i18n.text("flags.noEnvironment.lead"),
            title: i18n.text("flags.title"),
          }),
        page: (environment) => {
          const question = questionOf(search, {
            environmentId: environment.id,
            language: i18n.language,
            projectId: project.id,
          });

          const { answer, isOld, page } = answerTo(question, loaded);

          return html.div.children(
            guardedPage(
              html,
              FlagList(html, {
                onEmit: { WantedMore: () => onMore },
                props: {
                  answer,
                  environment,
                  environments,
                  now,
                  page,
                  route,
                },
                slots: { create: html.div.children(create) },
              }),
              guard
            ),
            page !== undefined &&
              ConnectionNotice(html, {
                i18n,
                isLost: isOld,
                text:
                  answer === "failed"
                    ? i18n.text("connection.cannotSearch")
                    : undefined,
              }),
            KeptCurrent(html, {
              onOutdated,
              newest: version,
              shown: current,
            })
          );
        },
      }),
      CheckedDrafts(html, {
        props: {
          environments,
          projectId: project.id,
          version: AsyncResult.value(version).pipe(Option.getOrUndefined)
            ?.version,
        },
      }),
    ]),
    Option.getOrUndefined
  );
};
