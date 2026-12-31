import { EnvironmentIdSchema, ProjectIdSchema } from "@louver/contracts/id";
import { queryOf } from "@louver/contracts/list/question";
import { isSearch } from "@louver/contracts/list/search";
import { PickField } from "@louver/ui/pick-field";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { KeptCurrent } from "#dashboard/projects/components/kept-current.ts";
import { firstRows, moreRows } from "#dashboard/projects/queries/paged-list.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { ListSegments } from "#dashboard/projects/queries/segments/list-segments.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { hasFailed, lastPage, menuOf, pageFor } from "./found-segments.ts";
import type { FoundSegments } from "./found-segments.ts";

const Events = UiSchema.TaggedEnum({
  LeftField: {},
  PickedSegment: { key: Schema.String },
});

const Message = UiSchema.TaggedEnum({
  ArrivedAnswer: {},
  AskedFocus: {},
  BlurredField: {},
  Closed: {},
  FoundOutdated: {},
  LearnedName: {},
  PassedTime: {},
  PickedSegment: { key: Schema.String },
  PressedEarlyEnter: {},
  Toggled: { isOpen: Schema.Boolean },
  TypedQuery: { query: Schema.String },
  WantedMore: {},
});

const Field = Html.ref("SegmentPicker", "button");

const focusField = HtmlCommand.Focus.make({ ref: Field }).pipe(Command.asNoop);

const longWait = "300 millis";

const RefreshSegments = loadAgain("flags/RefreshSegments", ListSegments);

const closed = {
  isOpen: false,
  isShown: false,
  isSlow: false,
  isSubmitted: false,
  query: "",
  rows: { count: firstRows, query: "" },
};

const isWaiting = (loaded: FoundSegments, query: string) =>
  !hasFailed(loaded.found) && Option.isNone(pageFor(loaded, query));

const PickedSchema = Schema.Struct({ key: Schema.String, name: Schema.String });

const Definition = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    held: Schema.optional(ListSegments.args),
    isOpen: Schema.Boolean,
    isShown: Schema.Boolean,
    isSlow: Schema.Boolean,
    isSubmitted: Schema.Boolean,
    picked: Schema.optional(PickedSchema),
    query: Schema.String,
    rows: Schema.Struct({ count: Schema.Natural, query: Schema.String }),
  }),
  name: "SegmentPicker",
  props: Schema.Struct({
    environmentId: EnvironmentIdSchema,
    error: Schema.optional(Schema.String),
    isGone: Schema.Boolean,
    isLabelHidden: Schema.Boolean,
    isNext: Schema.Boolean,
    label: Schema.String,
    name: Schema.optional(Schema.String),
    projectId: ProjectIdSchema,
    value: Schema.String,
  }),
  queries: {
    found: {
      args: ({ model: { isShown, query, rows }, props, reads }) => {
        const asked = queryOf(query);

        return isShown
          ? {
              question: {
                environmentId: props.environmentId,
                language: reads.i18n.language,
                projectId: props.projectId,
                query: asked,
              },
              rows: rows.query === asked ? rows.count : firstRows,
            }
          : undefined;
      },
      onChange: () => Message.ArrivedAnswer(),
      query: ListSegments,
    },
    held: {
      args: ({ model: { held } }) => held,
      dropPrevious: true,
      query: ListSegments,
    },
    version: {
      args: ({ model: { isShown }, props: { projectId } }) =>
        isShown ? { projectId } : undefined,
      query: WatchVersion,
    },
  },
  reads: { i18n: Texts },
  restore: false,
});

const pick = Definition.update("PickedSegment", (state, { key }) => {
  const { name: known, value } = state.props;

  const picked = lastPage(state.queries).pipe(
    Option.filter(() => key !== value || known === undefined),
    Option.flatMap(({ rows }) => Arr.findFirst(rows, (row) => row.key === key)),
    Option.map(({ name }) => ({ key, name })),
    Option.getOrUndefined
  );

  return state
    .evolve({ isOpen: false, isSubmitted: false, picked: () => picked })
    .emit(Events.PickedSegment({ key }));
});

const hold = Definition.update("ArrivedAnswer", (state) =>
  state.evolve({
    held: (held) =>
      state.queries.found.pipe(
        AsyncResult.value,
        Option.match({
          onNone: () => held,
          onSome: ({ asked, question }) => ({ question, rows: asked }),
        })
      ),
  })
);

const submit = Definition.update("PressedEarlyEnter", (state) =>
  Option.match(pageFor(state.queries, state.model.query), {
    onNone: () =>
      state.evolve({
        isSubmitted: !hasFailed(state.queries.found),
      }),
    onSome: ({ rows }) =>
      Option.match(Arr.head(rows), {
        onNone: () => state.evolve({ isSubmitted: false }),
        onSome: ({ key }) => pick(state, Message.PickedSegment({ key })),
      }),
  })
);

/**
 * The field of a rule that names a segment. It opens a list with a search, which asks the server for
 * the segments that fit, a part at a time. `value` is the key of the picked segment, or an empty text,
 * and `name` its name as far as the page knows it. With `isGone`, the page knows that nobody has this
 * segment any more. The field gets the focus when it appears with `isNext`, or when that turns true.
 *
 * `PickedSegment` has the key of the choice, and `LeftField` says that the person left the field or
 * closed the list without one.
 */
export const SegmentPicker = Definition.make({
  init: (state) => {
    const start = state.set(closed);

    return state.props.isNext ? start.run(focusField) : start;
  },
  onPropsChange: ({ isGone, isNext, name, value }, previous) => {
    if (isNext && !previous.isNext) {
      return Message.AskedFocus();
    }

    const isNews =
      isGone !== previous.isGone ||
      name !== previous.name ||
      value !== previous.value;

    return isNews && (isGone || name !== undefined)
      ? Message.LearnedName()
      : undefined;
  },
  subscriptions: ({ model: { isShown, query }, queries }) => [
    isShown &&
      isWaiting(queries, query) &&
      Subscription.make(
        "LongWait",
        Stream.as(
          Stream.fromEffect(Effect.sleep(longWait)),
          Message.PassedTime()
        )
      ),
  ],
  update: {
    ArrivedAnswer: (state) =>
      state.model.isSubmitted
        ? submit(state, Message.PressedEarlyEnter())
        : hold(state, Message.ArrivedAnswer()),
    AskedFocus: (state) => state.run(focusField),
    BlurredField: (state) =>
      state.model.isOpen ? state.model : state.emit(Events.LeftField()),
    Closed: (state) =>
      state.model.isOpen
        ? state.model
        : state.set({ ...closed, ...Struct.pick(state.model, ["picked"]) }),
    FoundOutdated: (state) => state.run(RefreshSegments.make()),
    LearnedName: (state) => state.set(Struct.omit(state.model, ["picked"])),
    PassedTime: (state) => state.evolve({ isSlow: true }),
    PickedSegment: pick,
    PressedEarlyEnter: (state, message) =>
      isSearch(state.model.query) ? submit(state, message) : state.model,
    Toggled: (state, { isOpen }) =>
      isOpen
        ? state.evolve({ isOpen, isShown: true })
        : state.evolve({ isOpen, isSubmitted: false }).emit(Events.LeftField()),
    TypedQuery: (state, { query }) =>
      state.evolve({
        isSlow: (isSlow) =>
          isSlow && isWaiting(state.queries, state.model.query),
        isSubmitted: false,
        query,
      }),
    WantedMore: (state) =>
      Option.match(pageFor(state.queries, state.model.query), {
        onNone: () => state.model,
        onSome: ({ question, rows }) =>
          state.evolve({
            rows: { count: moreRows(rows.length), query: question.query },
          }),
      }),
  },
  view: (html, { isOpen, isShown, isSlow, picked, query }) => {
    const { error, isLabelHidden, label, name, value } = html.props;
    const { found, held, version } = html.queries;
    const { i18n } = html.reads;
    const menu = menuOf(i18n, { found, held }, { isSlow, query });
    const pickedName = picked?.key === value ? picked.name : undefined;

    return html.div.class("contents").children(
      PickField(html, {
        error,
        isLabelHidden,
        isOpen,
        label,
        closeLabel: i18n.text("jump.close"),
        element: html.button.ref(Field).on("blur", Message.BlurredField()),
        items: menu.items,
        key: "picker",
        none: menu.none,
        onClosed: Message.Closed(),
        onEarlyEnter: menu.isEarly ? Message.PressedEarlyEnter() : undefined,
        onMore: menu.hasMore ? Message.WantedMore() : undefined,
        onPick: (key) => Message.PickedSegment({ key }),
        onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
        picked:
          value === ""
            ? undefined
            : { value, label: name ?? pickedName ?? value },
        placeholder: editorTexts(i18n).text("chooseSegment"),
        search: {
          label: segmentsTexts(i18n).text("list.search"),
          onUpdate: (text) => Message.TypedQuery({ query: text }),
          value: query,
        },
        status: menu.status,
      }),
      isShown &&
        KeptCurrent(html, {
          newest: version,
          onOutdated: Message.FoundOutdated(),
          shown: found,
        })
    );
  },
});
