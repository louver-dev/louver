import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { nextAttempt } from "#dashboard/components/page-state/guarded-page.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { CreateFlag } from "#dashboard/flags/details/create-flag.ts";
import { RefreshEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { FlagsContent } from "./flags-content.ts";
import { RefreshFlags, pagedFlags } from "./loaded-flags.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedAnswer: {},
  CrashedPage: { key: Schema.String },
  FoundOtherEnvironments: {},
  FoundOutdated: {},
  PressedRetry: {},
  WantedMore: {},
});

const Events = UiSchema.TaggedEnum({ LoadedFlags: {} });

const Definition = Html.component({
  children: ({ props: { project, route, user } }) => ({
    create: Component.child(CreateFlag, {
      props: { projectId: project.id, route, user },
    }),
  }),
  events: Events,
  message: Message,
  model: Schema.Struct({
    ...pagedFlags.model,
    attempt: Schema.Natural,
    crashedKey: Schema.String,
  }),
  name: "FlagsPage",
  props: Schema.Struct({
    project: ProjectSchema,
    route: AppRoute.subset(["Flags"]),
    user: UserSchema,
  }),
  queries: pagedFlags.queries(() => Message.ArrivedAnswer()),
  reads: { i18n: Texts },
  restore: (model) => pagedFlags.restore(model),
});

const hearAnswer = Definition.update((state) => {
  const next = state.evolve(pagedFlags.heard(state));

  return pagedFlags.read(state).status === "loading"
    ? next
    : next.emit(Events.LoadedFlags());
});

/**
 * The list of the flags of a project. `LoadedFlags` says that it has the first flags, or an error to
 * show. Back to the list finds the same place, also when the flags have to load again. If they do not
 * load, a retry still finds the open filter, its text and the number of flags, but starts at the top.
 * When a search does not get through, the flags from before stay.
 */
export const FlagsPage = Definition.make({
  head: ({ reads: { i18n } }) => [Head.title(i18n.text("flags.title"))],
  init: () => ({ ...pagedFlags.init, attempt: 0, crashedKey: "" }),
  subscriptions: (page) => [pagedFlags.isReturning(page) && Router.unsettled],
  update: {
    ArrivedAnswer: hearAnswer,
    CrashedPage: (state, { key }) => state.evolve({ crashedKey: key }),
    FoundOtherEnvironments: (state) => state.run(RefreshEnvironments.make()),
    FoundOutdated: (state) => state.run(RefreshFlags.make()),
    PressedRetry: (state) =>
      state
        .evolve({ attempt: nextAttempt(state.model) })
        .run(pagedFlags.retry.make()),
    WantedMore: (state) => state.evolve(pagedFlags.more(state)),
  },
  view: (html, { attempt, crashedKey }) => {
    const { project, route } = html.props;
    const shown = pagedFlags.read(html);

    const key = `${attempt}`;
    const hasCrashed = key === crashedKey;

    const create = html.children.create();

    const page = FlagsContent(html, {
      create: [create],
      guard: { hasCrashed, key, onCrash: Message.CrashedPage({ key }) },
      i18n: html.reads.i18n,
      onMore: Message.WantedMore(),
      onOtherEnvironments: Message.FoundOtherEnvironments(),
      onOutdated: Message.FoundOutdated(),
      loaded: html.queries,
      project,
      route,
      shown,
    });

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: {
        size: "page",
        status: hasCrashed ? "unknown" : shown.status,
      },
      slots: { page },
    });
  },
});
