import { FoundFlagSchema } from "@louver/contracts/flag/by-key";
import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { CurrentTime } from "#dashboard/api/current-time.ts";
import { nextAttempt } from "#dashboard/components/page-state/guarded-page.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { keptFlag } from "#dashboard/flags/queries/own-flag.ts";
import { FindOptions } from "#dashboard/projects/queries/flags/find-options.ts";
import { GetFlag } from "#dashboard/projects/queries/flags/get-flag.ts";
import {
  ListEnvironments,
  RefreshEnvironments,
  ofProject,
} from "#dashboard/projects/queries/project/list-environments.ts";
import { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { FlagContent, pageStatus } from "./flag-content.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedAnswer: {},
  CrashedPage: { key: Schema.String },
  DeletedFlag: {},
  FoundOtherEnvironments: {},
  FoundOutdated: {},
  PressedRetry: {},
});

const Events = UiSchema.TaggedEnum({ LoadedFlags: {} });

const RetryFlag = loadAgain(
  "flags/RetryFlag",
  GetFlag,
  ListEnvironments,
  WatchVersion
);

const RefreshFlag = loadAgain("flags/RefreshFlag", FindOptions, GetFlag);

const Definition = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    crashedKey: Schema.String,
    own: Schema.Option(FoundFlagSchema),
  }),
  name: "FlagPage",
  props: Schema.Struct({
    project: ProjectSchema,
    route: AppRoute.subset(["Flag"]),
    user: UserSchema,
  }),
  queries: {
    environments: {
      args: ofProject,
      onChange: () => Message.ArrivedAnswer(),
      query: ListEnvironments,
    },
    flag: {
      args: ({ props: { project, route } }) => ({
        key: route.params.flagKey,
        projectId: project.id,
      }),
      onChange: () => Message.ArrivedAnswer(),
      query: GetFlag,
      restore: false,
    },
    now: {
      args: () => ({}),
      onChange: () => Message.ArrivedAnswer(),
      query: CurrentTime,
    },
    people: { args: () => ({}), query: ListPeople },
    version: {
      args: ofProject,
      query: WatchVersion,
      restore: false,
    },
  },
  reads: { i18n: Texts },
});

const hearAnswer = Definition.update((state) => {
  const { environments, flag, now } = state.queries;
  const own = keptFlag({ flag, own: state.model.own });
  const next = state.evolve({ own });

  return pageStatus({ environments, flag, now, own }) === "loading"
    ? next
    : next.emit(Events.LoadedFlags());
});

/**
 * The page of the flag in the address. `LoadedFlags` says that it has the data, or an error to show.
 * The browser history keeps the flag. So Back shows it at once, with everything that the person typed
 * there, and the answer of the server may come later.
 */
export const FlagPage = Definition.make({
  head: ({ reads: { i18n } }) => [Head.title(i18n.text("flag.title"))],
  init: () => ({
    attempt: 0,
    crashedKey: "",
    own: Option.none(),
  }),
  update: {
    ArrivedAnswer: hearAnswer,
    CrashedPage: (state, { key }) => state.evolve({ crashedKey: key }),
    DeletedFlag: (state) => state.evolve({ own: Option.none() }),
    FoundOtherEnvironments: (state) => state.run(RefreshEnvironments.make()),
    FoundOutdated: (state) => state.run(RefreshFlag.make()),
    PressedRetry: (state) =>
      state.evolve({ attempt: nextAttempt(state.model) }).run(RetryFlag.make()),
  },
  view: (html, { attempt, crashedKey, own }) => {
    const { project, route, user } = html.props;
    const { environments, flag, now, people, version } = html.queries;
    const { i18n } = html.reads;
    const loaded = { environments, flag, now, own, people, version };

    const key = `${attempt}`;
    const hasCrashed = key === crashedKey;

    const page = FlagContent(html, {
      guard: { hasCrashed, key, onCrash: Message.CrashedPage({ key }) },
      onDeleted: Message.DeletedFlag(),
      onOtherEnvironments: Message.FoundOtherEnvironments(),
      onOutdated: Message.FoundOutdated(),
      i18n,
      loaded,
      project,
      route,
      user,
    });

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: {
        size: "page",
        status: hasCrashed ? "unknown" : pageStatus(loaded),
      },
      slots: { page },
    });
  },
});
