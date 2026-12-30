import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { liveItems } from "../../api/known-items.ts";
import { ConnectionNotice } from "../../components/connection-notice.ts";
import { nextAttempt } from "../../components/page-state/guarded-page.ts";
import { loadAgain, loadStatus } from "../../components/page-state/load.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { Drafts } from "../../flag-config/drafts/drafts.ts";
import { CurrentTime } from "../../flags/queries/current-time.ts";
import { WatchFlags } from "../../flags/queries/watch-flags.ts";
import {
  ListEnvironments,
  ofProject,
} from "../../projects/queries/list-environments.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { AppRoute } from "../../routes.ts";
import { Texts } from "../../texts/i18n.ts";
import { arrivedList } from "./arrived-list.ts";
import { FlagContent } from "./flag-content.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedList: {},
  CrashedPage: { key: Schema.String },
  PressedRetry: {},
});

const Events = UiSchema.TaggedEnum({ LoadedFlags: {} });

const RetryFlag = loadAgain("flags/RetryFlag", ListEnvironments, WatchFlags);

/**
 * The page of the flag in the address. `LoadedFlags` says that it has the data, or an error to show.
 * A person who comes back to it does not wait for the list of all flags.
 */
export const FlagPage = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    crashedKey: Schema.String,
    /** Whether the person came here with Back or Forward. */
    hasReturned: Schema.Boolean,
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
      onChange: () => Message.ArrivedList(),
      query: ListEnvironments,
    },
    flags: {
      args: ofProject,
      onChange: () => Message.ArrivedList(),
      query: WatchFlags,
      restore: false,
    },
    now: { args: () => ({}), query: CurrentTime },
    people: { args: () => ({}), query: ListPeople },
  },
  reads: { i18n: Texts },
  restore: (model) => ({ ...model, hasReturned: true }),
}).make({
  head: ({ reads: { i18n } }) => [Head.title(i18n.text("flag.title"))],
  init: () => ({ attempt: 0, crashedKey: "", hasReturned: false }),
  update: {
    ArrivedList: (state) => {
      const { environments, flags } = state.queries;

      const next = arrivedList(
        { projectId: state.props.project.id, shelf: "flags" },
        { environments, items: liveItems(flags) }
      ).pipe(
        Option.match({
          onNone: () => state,
          onSome: (message) => state.send(Drafts, message),
        })
      );

      const needed = state.model.hasReturned ? environments : flags;

      return loadStatus(environments, needed) === "loading"
        ? next
        : next.emit(Events.LoadedFlags());
    },
    CrashedPage: (state, { key }) => state.evolve({ crashedKey: key }),
    PressedRetry: (state) =>
      state.evolve({ attempt: nextAttempt(state.model) }).run(RetryFlag.make()),
  },
  view: (html, { attempt, crashedKey, hasReturned }) => {
    const { project, route, user } = html.props;
    const { environments, flags: list, now, people } = html.queries;
    const { i18n } = html.reads;
    const flags = hasReturned ? AsyncResult.success([]) : liveItems(list);

    const key = `${attempt}`;
    const hasCrashed = key === crashedKey;

    const page = Option.all({
      environments: AsyncResult.value(environments),
      flags: AsyncResult.value(flags),
      now: AsyncResult.value(now),
    }).pipe(
      Option.map((known) => [
        FlagContent(html, {
          environments: known.environments,
          guard: { hasCrashed, key, onCrash: Message.CrashedPage({ key }) },
          now: known.now,
          people: AsyncResult.value(people).pipe(Option.getOrElse(() => [])),
          i18n,
          project,
          route,
          user,
        }),
        ConnectionNotice(html, {
          i18n,
          isLost: list.waiting || loadStatus(list) !== "ready",
        }),
      ]),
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
