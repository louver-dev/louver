import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { CurrentTime } from "#dashboard/api/current-time.ts";
import { liveItems } from "#dashboard/api/known-items.ts";
import {
  loadAgain,
  loadStatus,
} from "#dashboard/components/page-state/load.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { CheckedDrafts } from "#dashboard/flags/drafts/checked-drafts.ts";
import { KeptEnvironments } from "#dashboard/projects/components/kept-current.ts";
import {
  ListEnvironments,
  RefreshEnvironments,
  ofProject,
} from "#dashboard/projects/queries/project/list-environments.ts";
import {
  ListMembers,
  roleArgs,
} from "#dashboard/projects/queries/project/list-members.ts";
import { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { WatchSegments } from "#dashboard/projects/queries/segments/watch-segments.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { SegmentsContent } from "./segments-content.ts";

const SegmentsRoute = AppRoute.subset(["Segments", "Segment"]);

const Message = UiSchema.TaggedEnum({
  CrashedPage: { key: Schema.String },
  FoundOtherEnvironments: {},
  PressedRetry: {},
});

const RetrySegments = loadAgain(
  "segments/RetrySegments",
  ListEnvironments,
  WatchSegments
);

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    crashedKey: Schema.String,
  }),
  name: "SegmentsPage",
  props: Schema.Struct({
    project: ProjectSchema,
    route: SegmentsRoute,
    user: UserSchema,
  }),
  queries: {
    environments: {
      args: ofProject,
      query: ListEnvironments,
    },
    members: {
      args: ({ props }) => roleArgs(props.user, props.project.id),
      query: ListMembers,
    },
    now: {
      args: () => ({}),
      query: CurrentTime,
    },
    people: { args: () => ({}), query: ListPeople },
    segments: {
      args: ofProject,
      query: WatchSegments,
    },
    version: { args: ofProject, query: WatchVersion, restore: false },
  },
  reads: { i18n: Texts },
});

/** The list of all segments of a project, or the page of the one in the address. */
export const SegmentsPage = Definition.make({
  head: ({ props: { route }, reads: { i18n } }) => [
    Head.title(
      segmentsTexts(i18n).text(AppRoute.guards.Segment(route) ? "one" : "title")
    ),
  ],
  init: () => ({ attempt: 0, crashedKey: "" }),
  update: {
    CrashedPage: (state, { key }) => state.evolve({ crashedKey: key }),
    FoundOtherEnvironments: (state) => state.run(RefreshEnvironments.make()),
    PressedRetry: (state) =>
      state.evolve({ attempt: (count) => count + 1 }).run(RetrySegments.make()),
  },
  view: (html, { attempt, crashedKey }) => {
    const { i18n } = html.reads;
    const { project, route, user } = html.props;

    const loaded = html.queries;
    const { environments, members, now, people, segments } = loaded;

    const isOne = AppRoute.guards.Segment(route);
    const pageKey = `${isOne ? route.params.segmentKey : ""}#${attempt}`;
    const hasCrashed = pageKey === crashedKey;

    const guard = {
      hasCrashed,
      key: pageKey,
      onCrash: Message.CrashedPage({ key: pageKey }),
    };

    const page = Option.all({
      segments: segments.pipe(liveItems, AsyncResult.value),
      environments: AsyncResult.value(environments),
      now: AsyncResult.value(now),
    }).pipe(
      Option.map((known) => [
        SegmentsContent(html, {
          ...known,
          guard,
          i18n,
          members,
          project,
          route,
          user,
          isLoading: segments.waiting,
          people: AsyncResult.value(people).pipe(Option.getOrElse(() => [])),
        }),
        KeptEnvironments(html, {
          environments,
          onOutdated: Message.FoundOtherEnvironments(),
          places: known.segments[0]?.environments,
        }),
        CheckedDrafts(html, {
          props: {
            projectId: project.id,
            version: AsyncResult.value(loaded.version).pipe(
              Option.getOrUndefined
            )?.version,
          },
        }),
      ]),
      Option.getOrUndefined
    );

    const status = hasCrashed
      ? "unknown"
      : loadStatus(environments, now, segments);

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: { size: "page", status },
      slots: { page },
    });
  },
});
