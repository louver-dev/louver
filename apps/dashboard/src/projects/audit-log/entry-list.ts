import { AuditRecordIdSchema } from "@louver/contracts/audit/event";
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

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { FocusIfLost } from "#dashboard/components/page/focus-next.ts";
import { LogSearchSchema } from "#dashboard/domain/log-search.ts";
import { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import { ListProjects } from "#dashboard/projects/queries/project/list-projects.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { ListEntries } from "./list-entries.ts";
import { itemsOf, moreOf, newestOf } from "./loaded-entries.ts";
import { logAddress } from "./log-address.ts";
import {
  isIncomplete,
  isWithoutEntry,
  knownIn,
  logStatus,
  pickedIn,
} from "./log-data.ts";
import { EntryDays, LogEnd, LogStart, NoEntries } from "./log-view.ts";

const Events = UiSchema.TaggedEnum({ RequestedReset: {} });

const Message = UiSchema.TaggedEnum({
  ArrivedEntries: {},
  BlurredMore: {},
  ChangedLog: {},
  FocusedMore: {},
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
  ListPeople
);

const LoadNames = loadAgain("projects/LoadNames", ListPeople, ListProjects);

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
          from: search.entry,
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
      onChange: () => Message.ArrivedEntries(),
      query: ListEntries,
    },
    environments: {
      args: ({ props: { project } }) => project && { projectId: project.id },
      query: ListEnvironments,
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
    const { isOwner, project, search } = html.props;
    const address = logAddress({ project, scope: search.scope });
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
        newestHref: search.entry === undefined ? undefined : address.newest,
        onNewer: Message.PressedNewer(),
        shown: shown.length,
      }),
      EntryDays(html, {
        address,
        i18n,
        isOwner,
        marked,
        now,
        search,
        directory: knownIn(html.queries),
        entries: shown,
        markedRef: Marked,
      }),
      LogEnd(html, {
        i18n,
        search,
        endRef: End,
        more: moreOf(entries),
        moreRef: MoreButton,
        onBlur: Message.BlurredMore(),
        onFocus: Message.FocusedMore(),
        onMore: Message.PressedMore(),
      })
    );
  }
);

const dated = Definition.fragment((html, model: typeof ModelSchema.Type) =>
  Option.match(html.props.now, {
    onNone: () => false as const,
    onSome: (now) => list(html, model, now),
  })
);

const nothing = Definition.fragment((html) => {
  const { project, search } = html.props;

  return NoEntries(html, {
    address: logAddress({ project, scope: search.scope }),
    i18n: html.reads.i18n,
    onReset: Message.PressedReset(),
    search,
  });
});

/** The entries of the audit log that fit the `search`, in groups by day. With an `entry` in the `search`, they begin there. `RequestedReset` asks for the log without filters. */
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
    const { project, search } = html.props;
    const isEmpty = isWithoutEntry(search, html.queries);
    const isBusy = model.isChanging && html.queries.entries.waiting;
    const status = logStatus(html.queries, { isBusy, project, search });

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: { size: "page", status },
      slots: {
        page:
          status === "ready" &&
          (search.entry === undefined && !isBusy
            ? html.div.onMount(FocusIfLost())
            : html.div
          )
            .attrs({ "aria-busy": isBusy ? "true" : undefined, tabindex: "-1" })
            .class("outline-none", isBusy && "opacity-60")
            .children(isEmpty ? nothing(html) : dated(html, model)),
      },
    });
  },
});
