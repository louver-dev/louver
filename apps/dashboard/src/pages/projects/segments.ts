import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { liveItems } from "../../api/live-query.ts";
import { loadAgain, loadStatus } from "../../components/page-state/load.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { Drafts, DraftsMessage } from "../../flag-config/drafts/drafts.ts";
import { CurrentTime } from "../../flags/queries/current-time.ts";
import { WatchFlags } from "../../flags/queries/watch-flags.ts";
import { rightsIn } from "../../projects/can-edit.ts";
import { CheckAccess, isRefused } from "../../projects/check-access.ts";
import {
  ListEnvironments,
  ofProject,
} from "../../projects/queries/list-environments.ts";
import { ListMembers, roleArgs } from "../../projects/queries/list-members.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { WatchSegments } from "../../projects/queries/watch-segments.ts";
import { AppRoute } from "../../routes.ts";
import { segmentsTexts } from "../../texts/areas/segments/segments-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import { SegmentsContent } from "./segments-content.ts";

const SegmentsRoute = AppRoute.subset(["Segments", "Segment"]);

const Message = UiSchema.TaggedEnum({
  Arrived: {},
  Crashed: { key: Schema.String },

  PressedRetry: {},
});

const Retry = loadAgain(ListEnvironments, WatchSegments, WatchFlags);

/** The list of all segments of a project, or the page of the one in the address. */
export const SegmentsPage = Html.component({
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
      onChange: () => Message.Arrived(),
      query: ListEnvironments,
    },
    flags: {
      args: ({ props }) =>
        AppRoute.guards.Segment(props.route)
          ? { projectId: props.project.id }
          : undefined,
      query: WatchFlags,
    },
    members: {
      args: ({ props }) => roleArgs(props.user, props.project.id),
      query: ListMembers,
    },
    now: { args: () => ({}), query: CurrentTime },
    people: { args: () => ({}), query: ListPeople },
    segments: {
      args: ofProject,
      onChange: () => Message.Arrived(),
      query: WatchSegments,
    },
  },
  reads: { i18n: Texts },
}).make({
  head: ({ props: { route }, reads: { i18n } }) => [
    Head.title(
      segmentsTexts(i18n).text(AppRoute.guards.Segment(route) ? "one" : "title")
    ),
  ],
  init: () => ({ attempt: 0, crashedKey: "" }),
  update: {
    Arrived: (state) => {
      const { environments, segments } = state.queries;
      const next = isRefused(segments) ? state.run(CheckAccess.make()) : state;

      return Option.all({
        environments: AsyncResult.value(environments),
        segments: segments.pipe(liveItems, AsyncResult.value),
      }).pipe(
        Option.match({
          onNone: () => next,
          onSome: (known) =>
            next.send(
              Drafts,
              DraftsMessage.ArrivedSegments({
                environmentIds: Arr.map(known.environments, ({ id }) => id),
                projectId: state.props.project.id,
                segmentIds: Arr.map(known.segments, ({ id }) => id),
              })
            ),
        })
      );
    },
    Crashed: (state, { key }) => state.evolve({ crashedKey: key }),
    PressedRetry: (state) =>
      state.evolve({ attempt: (count) => count + 1 }).run(Retry.make()),
  },
  view: (html, { attempt, crashedKey }) => {
    const { i18n } = html.reads;
    const { project, route, user } = html.props;
    const { environments, flags, members, now } = html.queries;
    const { people, segments } = html.queries;

    const isOne = AppRoute.guards.Segment(route);
    const pageKey = `${isOne ? route.params.segmentKey : ""}#${attempt}`;
    const hasCrashed = pageKey === crashedKey;

    const guard = {
      hasCrashed,
      key: pageKey,
      onCrash: Message.Crashed({ key: pageKey }),
    };

    const page = Option.all({
      segments: segments.pipe(liveItems, AsyncResult.value),
      environments: AsyncResult.value(environments),
      now: AsyncResult.value(now),
    }).pipe(
      Option.map((known) =>
        SegmentsContent(html, {
          ...known,
          guard,
          i18n,
          project,
          route,
          user,
          flags: liveItems(flags).pipe(
            AsyncResult.value,
            Option.getOrElse(() => [])
          ),
          isLoading: segments.waiting,
          people: AsyncResult.value(people).pipe(Option.getOrElse(() => [])),
          rights: rightsIn({ adminsOnly: false }, user, members),
        })
      ),
      Option.getOrUndefined
    );

    const needed = [environments, now, segments, ...(isOne ? [flags] : [])];

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: {
        size: "page",
        status: hasCrashed ? "unknown" : loadStatus(...needed),
      },
      slots: { page },
    });
  },
});
