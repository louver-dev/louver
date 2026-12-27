import { AuditRecordIdSchema } from "@louver/contracts/audit-event";
import { ProjectSchema } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";

import { loadAgain, loadStatus } from "../../components/page-state/load.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { LogSearchSchema, isLogFiltered } from "../../domain/log-search.ts";
import { Texts } from "../../texts/i18n.ts";
import { CheckAccess, whenRefused } from "../check-access.ts";
import { ListEnvironments } from "../queries/list-environments.ts";
import { ListPeople } from "../queries/list-people.ts";
import { ListProjects } from "../queries/list-projects.ts";
import { ListEntries } from "./list-entries.ts";
import { ListNames } from "./list-names.ts";
import { itemsOf, moreOf, newestOf } from "./loaded-entries.ts";
import {
  isIncomplete,
  isWithoutHit,
  knownIn,
  namesIn,
  pickedIn,
  projectsIn,
} from "./log-data.ts";
import { EntryDays, LogEnd, LogStart, NoEntries } from "./log-view.ts";

const Events = UiSchema.TaggedEnum({ RequestedReset: {} });

const Message = UiSchema.TaggedEnum({
  ArrivedEntries: {},
  BlurredMore: {},
  ChangedLog: {},
  FocusedMore: {},
  LostAccess: {},
  PressedMore: {},
  PressedNewer: {},
  PressedReset: {},
  PressedRetry: {},
});

const End = Html.ref("EndOfLog", "p");
const Marked = Html.ref("MarkedEntry", "li");
const MoreButton = Html.ref("OlderEntries", "button");

const RetryEntries = loadAgain(
  "projects/RetryEntries",
  ListEntries,
  ListEnvironments,
  ListNames,
  ListPeople
);

const LoadNames = loadAgain(
  "projects/LoadNames",
  ListNames,
  ListPeople,
  ListProjects
);

const EntryIdSchema = Schema.Option(AuditRecordIdSchema);

const ModelSchema = Schema.Struct({
  isChanging: Schema.Boolean,
  isOnMore: Schema.Boolean,
  lastBeforeMore: EntryIdSchema,
  marked: EntryIdSchema,
  namesLoadedFor: EntryIdSchema,
  newestShown: EntryIdSchema,
});

const start: typeof ModelSchema.Type = {
  isChanging: false,
  isOnMore: false,
  lastBeforeMore: Option.none(),
  marked: Option.none(),
  namesLoadedFor: Option.none(),
  newestShown: Option.none(),
};

const Definition = Html.component({
  events: Events,
  message: Message,
  model: ModelSchema,
  name: "EntryList",
  props: Schema.Struct({
    isOwner: Schema.Boolean,
    now: Schema.Option(Schema.Date),
    project: Schema.UndefinedOr(ProjectSchema),
    search: LogSearchSchema,
  }),
  queries: {
    entries: {
      args: ({ props: { project, search }, queries }) => {
        const environmentIds = pickedIn(search, queries.environments);

        const filters = {
          environmentIds,
          actorIds: search.person,
          subjects: search.about,
        };

        const args =
          search.scope === "installation" || project === undefined
            ? filters
            : { ...filters, projectId: project.id };

        return Arr.isReadonlyArrayNonEmpty(search.env) &&
          Arr.isReadonlyArrayEmpty(environmentIds)
          ? undefined
          : args;
      },
      onChange: (result) =>
        whenRefused(() => Message.LostAccess())(result) ??
        Message.ArrivedEntries(),
      query: ListEntries,
    },
    environments: {
      args: ({ props: { project } }) => project && { projectId: project.id },
      query: ListEnvironments,
    },
    names: {
      args: ({ props, queries }) => projectsIn(props.project, queries),
      queryMany: ListNames,
    },
    people: { args: () => ({}), query: ListPeople },
    projects: { args: () => ({}), query: ListProjects },
  },
  reads: { i18n: Texts },
  restore: (model) => ({ ...model, isOnMore: false }),
});

const focusOlder = Definition.update("ArrivedEntries", (state) => {
  const { isOnMore, lastBeforeMore } = state.model;
  const { entries } = state.queries;
  const more = moreOf(entries);

  if (Option.isNone(lastBeforeMore) || more === "Loading") {
    return state.model;
  }

  const next = Fn.pipe(
    itemsOf(entries),
    Arr.findFirst(({ id }) => id < lastBeforeMore.value)
  );

  if (Option.isSome(next)) {
    const arrived = state.evolve({
      lastBeforeMore: Option.none(),
      marked: Option.some(next.value.id),
    });

    return isOnMore
      ? arrived.run(HtmlCommand.focus(Marked, () => Component.noop))
      : arrived;
  }

  return isOnMore && more === "End"
    ? state
        .evolve({ lastBeforeMore: Option.none() })
        .run(HtmlCommand.focus(End, () => Component.noop))
    : state.model;
});

const showArrived = Definition.update("ArrivedEntries", (state) => {
  const { entries } = state.queries;

  if (!AsyncResult.isSuccess(entries) || entries.waiting) {
    return state.model;
  }

  const newest = newestOf(entries);

  const arrived = state.evolve({
    isChanging: false,
    newestShown: (shown) => Option.orElse(shown, () => newest),
  });

  return !Equal.equals(newest, state.model.namesLoadedFor) &&
    isIncomplete(state.queries)
    ? arrived.evolve({ namesLoadedFor: newest }).run(LoadNames.make())
    : arrived;
});

const list = Definition.fragment(
  (html, { marked, newestShown }: typeof ModelSchema.Type, now: Date) => {
    const { isOwner, search } = html.props;
    const { i18n } = html.reads;
    const { entries } = html.queries;
    const items = itemsOf(entries);

    const known = Arr.filter(items, ({ id }) =>
      Option.match(newestShown, {
        onNone: () => true,
        onSome: (top) => id <= top,
      })
    );

    const shown = Arr.isArrayNonEmpty(known) ? known : items;

    return html.div.children(
      LogStart(html, {
        i18n,
        newer: items.length - shown.length,
        onNewer: Message.PressedNewer(),
        shown: shown.length,
      }),
      EntryDays(html, {
        i18n,
        isOwner,
        marked,
        now,
        directory: knownIn(html.queries),
        entries: shown,
        markedRef: Marked,
        scope: search.scope,
      }),
      LogEnd(html, {
        i18n,
        endRef: End,
        isFiltered: isLogFiltered(search),
        more: moreOf(entries),
        moreRef: MoreButton,
        onBlur: Message.BlurredMore(),
        onFocus: Message.FocusedMore(),
        onMore: Message.PressedMore(),
      })
    );
  }
);

const nothing = Definition.fragment((html) =>
  NoEntries(html, {
    i18n: html.reads.i18n,
    onReset: Message.PressedReset(),
    search: html.props.search,
  })
);

/** The entries of the audit log that fit the `search`, in groups by day. `RequestedReset` asks for the log without filters. */
export const EntryList = Definition.make({
  init: () => start,
  onPropsChange: (props, previous) =>
    Equal.equals(props.search, previous.search)
      ? undefined
      : Message.ChangedLog(),
  update: {
    ArrivedEntries: (state) => state.combine(focusOlder, showArrived),
    BlurredMore: (state) => state.evolve({ isOnMore: false }),
    ChangedLog: () => ({ ...start, isChanging: true }),
    FocusedMore: (state) => state.evolve({ isOnMore: true }),
    LostAccess: (state) => state.run(CheckAccess.make()),
    PressedMore: (state) =>
      state
        .evolve({
          lastBeforeMore: Fn.pipe(
            itemsOf(state.queries.entries),
            Arr.last,
            Option.map(({ id }) => id)
          ),
        })
        .loadMore("entries")
        .run(HtmlCommand.focus(MoreButton, () => Component.noop)),
    PressedNewer: (state) => {
      const newest = newestOf(state.queries.entries);

      return state
        .evolve({ marked: newest, newestShown: newest })
        .run(HtmlCommand.focus(Marked, () => Component.noop));
    },
    PressedReset: (state) => state.emit(Events.RequestedReset()),
    PressedRetry: (state) => state.run(RetryEntries.make()),
  },
  view: (html, model) => {
    const { now, project, search } = html.props;
    const { entries, environments, people } = html.queries;
    const isImpossible = isWithoutHit(search, environments);

    const ofProject =
      project === undefined
        ? []
        : [environments, namesIn(html.queries.names, project.id)];

    const status = isImpossible
      ? "ready"
      : loadStatus(...ofProject, people, entries);

    const isBusy = model.isChanging && entries.waiting;

    const log =
      isImpossible || Fn.pipe(entries, itemsOf, Arr.isReadonlyArrayEmpty)
        ? [nothing(html)]
        : Fn.pipe(
            Option.map(now, (at) => list(html, model, at)),
            Option.toArray
          );

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: { size: "page", status },
      slots: {
        page:
          status === "ready" &&
          html.div
            .attr("aria-busy", isBusy ? "true" : undefined)
            .class(isBusy && "opacity-60")
            .children(log),
      },
    });
  },
});
