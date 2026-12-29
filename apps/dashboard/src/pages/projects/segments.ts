import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { allowedList, liveItems } from "../../api/known-items.ts";
import { loadAgain, loadStatus } from "../../components/page-state/load.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { Drafts } from "../../flag-config/drafts/drafts.ts";
import { CurrentTime } from "../../flags/queries/current-time.ts";
import { WatchFlags } from "../../flags/queries/watch-flags.ts";
import { CheckAccess } from "../../projects/check-access.ts";
import {
  ListEnvironments,
  ofProject,
} from "../../projects/queries/list-environments.ts";
import { ListMembers, roleArgs } from "../../projects/queries/list-members.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { WatchSegments } from "../../projects/queries/watch-segments.ts";
import { AppRoute } from "../../routes.ts";
import { knownUses } from "../../segments/uses/known-uses.ts";
import { segmentsTexts } from "../../texts/areas/segments/segments-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import { arrivedList } from "./arrived-list.ts";
import { SegmentsContent } from "./segments-content.ts";

const SegmentsRoute = AppRoute.subset(["Segments", "Segment"]);

const Message = UiSchema.TaggedEnum({
  ArrivedList: {},
  CrashedPage: { key: Schema.String },
  PassedMinute: {},
  PressedRetry: {},
});

const RetrySegments = loadAgain(
  "segments/RetrySegments",
  ListEnvironments,
  WatchSegments,
  WatchFlags
);

const RetryUses = loadAgain("segments/RetryUses", WatchFlags);

/** The list of all segments of a project, or the page of the one in the address. That page does not wait for the flags, so that Back shows it at once with everything that the person typed there. */
export const SegmentsPage = Html.component({
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    crashedKey: Schema.String,
    /** Whether the segments and the flags have been complete since the person came to the page. */
    hasLists: Schema.Boolean,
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
      onChange: () => Message.ArrivedList(),
      query: ListEnvironments,
    },
    flags: {
      args: ({ props }) =>
        AppRoute.guards.Segment(props.route)
          ? { projectId: props.project.id }
          : undefined,
      onChange: () => Message.ArrivedList(),
      query: WatchFlags,
      restore: false,
    },
    members: {
      args: ({ props }) => roleArgs(props.user, props.project.id),
      query: ListMembers,
    },
    now: {
      args: () => ({}),
      onChange: () => Message.PassedMinute(),
      query: CurrentTime,
    },
    people: { args: () => ({}), query: ListPeople },
    segments: {
      args: ofProject,
      onChange: () => Message.ArrivedList(),
      query: WatchSegments,
    },
  },
  reads: { i18n: Texts },
  restore: (model) => ({ ...model, hasLists: false }),
}).make({
  head: ({ props: { route }, reads: { i18n } }) => [
    Head.title(
      segmentsTexts(i18n).text(AppRoute.guards.Segment(route) ? "one" : "title")
    ),
  ],
  init: () => ({ attempt: 0, crashedKey: "", hasLists: false }),
  update: {
    ArrivedList: (state) => {
      const { environments, segments } = state.queries;
      const uses = knownUses(state.queries, state.model.hasLists);

      const known = state.evolve({
        hasLists: (hasLists) => hasLists || uses === "all",
      });

      const next = uses === "refused" ? known.run(CheckAccess.make()) : known;

      return arrivedList(
        { projectId: state.props.project.id, shelf: "segments" },
        { environments, items: liveItems(segments) }
      ).pipe(
        Option.match({
          onNone: () => next,
          onSome: (message) => next.send(Drafts, message),
        })
      );
    },
    CrashedPage: (state, { key }) => state.evolve({ crashedKey: key }),
    PassedMinute: (state) =>
      state.queries.segments.pipe(AsyncResult.value, Option.isSome) &&
      knownUses(state.queries, state.model.hasLists) === "failed"
        ? state.run(RetryUses.make())
        : state,
    PressedRetry: (state) =>
      state.evolve({ attempt: (count) => count + 1 }).run(RetrySegments.make()),
  },
  view: (html, { attempt, crashedKey, hasLists }) => {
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
      onCrash: Message.CrashedPage({ key: pageKey }),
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
          members,
          project,
          route,
          user,
          flags: flags.pipe(
            allowedList,
            liveItems,
            AsyncResult.value,
            Option.getOrElse(() => [])
          ),
          isLoading: segments.waiting,
          knownUses: knownUses(html.queries, hasLists),
          people: AsyncResult.value(people).pipe(Option.getOrElse(() => [])),
        })
      ),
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
