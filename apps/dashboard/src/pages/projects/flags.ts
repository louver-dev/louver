import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { ConnectionNotice } from "../../components/connection-notice.ts";
import { guardedPage } from "../../components/page-state/guarded-page.ts";
import { loadAgain, loadStatus } from "../../components/page-state/load.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { FlagList } from "../../flags/components/flag-list.ts";
import { NoEnvironment } from "../../flags/components/no-environment.ts";
import { CreateFlag } from "../../flags/details/create-flag.ts";
import { CurrentTime } from "../../flags/queries/current-time.ts";
import { WatchFlags } from "../../flags/queries/watch-flags.ts";
import { Texts } from "../../i18n.ts";
import { CheckAccess, whenRefused } from "../../projects/check-access.ts";
import { ListEnvironments } from "../../projects/queries/list-environments.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { AppRoute } from "../../routes.ts";
import { LateFlagAt } from "./flag.ts";

const Message = UiSchema.TaggedEnum({
  Crashed: { key: Schema.String },
  LostAccess: {},
  PressedRetry: {},
});

const Retry = loadAgain(ListEnvironments, WatchFlags);

const FlagsRoute = AppRoute.subset(["Flags", "Flag"]);

/** The list of all flags of a project, or the page of the one in the address. */
export const FlagsPage = Html.component({
  children: ({ props: { project, route, user } }) => ({
    create:
      AppRoute.guards.Flags(route) &&
      Component.child(CreateFlag, {
        props: { projectId: project.id, route, user },
      }),
  }),
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    crashedKey: Schema.String,
  }),
  name: "FlagsPage",
  props: Schema.Struct({
    project: ProjectSchema,
    route: FlagsRoute,
    user: UserSchema,
  }),
  queries: {
    environments: {
      args: ({ props }) => ({ projectId: props.project.id }),
      query: ListEnvironments,
    },
    flags: {
      args: ({ props }) => ({ projectId: props.project.id }),
      onChange: whenRefused(() => Message.LostAccess()),
      query: WatchFlags,
    },
    now: { args: () => ({}), query: CurrentTime },
    people: { args: () => ({}), query: ListPeople },
  },
  reads: { i18n: Texts },
}).make({
  head: ({ props: { route }, reads: { i18n } }) => [
    Head.title(
      i18n.text(AppRoute.guards.Flag(route) ? "flag.title" : "flags.title")
    ),
  ],
  init: () => ({ attempt: 0, crashedKey: "" }),
  update: {
    Crashed: (state, { key }) => state.evolve({ crashedKey: key }),
    LostAccess: (state) => state.run(CheckAccess.make()),
    PressedRetry: (state) =>
      state.evolve({ attempt: (attempt) => attempt + 1 }).run(Retry.make()),
  },
  view: (html, { attempt, crashedKey }) => {
    const { project, route, user } = html.props;
    const { environments, flags, now, people } = html.queries;
    const { i18n } = html.reads;

    const flagKey = AppRoute.guards.Flag(route) ? route.params.flagKey : "";
    const pageKey = `${flagKey}#${attempt}`;
    const hasCrashed = pageKey === crashedKey;

    const guard = {
      hasCrashed,
      key: pageKey,
      onCrash: Message.Crashed({ key: pageKey }),
    };

    const page = Option.all({
      environments: AsyncResult.value(environments),
      flags: AsyncResult.value(flags),
      now: AsyncResult.value(now),
    }).pipe(
      Option.map((known) => {
        const environment = Arr.findFirst(
          known.environments,
          ({ key }) => key === route.search.env
        ).pipe(Option.orElse(() => Arr.head(known.environments)));

        if (Option.isNone(environment)) {
          return NoEnvironment(html, { i18n, project });
        }

        const shared = {
          environment: environment.value,
          environments: known.environments,
          now: known.now,
          people: AsyncResult.value(people).pipe(Option.getOrElse(() => [])),
          user,
        };

        return html.div.children(
          FlagsRoute.match(route, {
            Flag: (one) =>
              guardedPage(
                html,
                LateFlagAt(html, {
                  props: { ...shared, flags: known.flags, route: one },
                }),
                guard
              ),
            Flags: (list) =>
              guardedPage(
                html,
                FlagList(html, {
                  props: { ...shared, flags: known.flags, route: list },
                  slots: { create: html.div.children(html.children.create()) },
                }),
                guard
              ),
          }),
          ConnectionNotice(html, { i18n, isLost: flags.waiting })
        );
      }),
      Option.getOrUndefined
    );

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: {
        size: "page",
        status: hasCrashed ? "unknown" : loadStatus(environments, flags, now),
      },
      slots: { page },
    });
  },
});
