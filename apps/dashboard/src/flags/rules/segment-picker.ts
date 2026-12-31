import { EnvironmentIdSchema, ProjectIdSchema } from "@louver/contracts/id";
import type { ListQuestionSchema } from "@louver/contracts/list/question";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { KeptCurrent } from "#dashboard/projects/components/kept-current.ts";
import {
  foundRows,
  pickerRows,
} from "#dashboard/projects/components/picker/found-rows.ts";
import { SearchPicker } from "#dashboard/projects/components/picker/search-picker.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { ListSegments } from "#dashboard/projects/queries/segments/list-segments.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Events = UiSchema.TaggedEnum({
  LeftField: {},
  PickedSegment: { key: Schema.String },
});

const Message = UiSchema.TaggedEnum({
  ArrivedAnswer: {},
  Closed: {},
  FoundOutdated: {},
  LearnedName: {},
  LeftField: {},
  Opened: {},
  PickedSegment: { key: Schema.String, name: Schema.String },
  Searched: { query: Schema.String },
  WantedMore: {},
});

const RefreshSegments = loadAgain("flags/RefreshSegments", ListSegments);

const segments = pickerRows({
  query: ListSegments,
  questionOf: (
    {
      props: { environmentId, projectId },
      reads: { i18n },
    }: {
      readonly props: Pick<
        typeof ListQuestionSchema.Type,
        "environmentId" | "projectId"
      >;
      readonly reads: {
        readonly i18n: Pick<typeof ListQuestionSchema.Type, "language">;
      };
    },
    query
  ) => ({ environmentId, projectId, query, language: i18n.language }),
});

const Definition = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    ...segments.model,
    picked: Schema.optional(
      Schema.Struct({ key: Schema.String, name: Schema.String })
    ),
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
    ...segments.queries(() => Message.ArrivedAnswer()),
    version: {
      args: ({ model: { isShown }, props: { projectId } }) =>
        isShown ? { projectId } : undefined,
      query: WatchVersion,
    },
  },
  reads: { i18n: Texts },
  restore: false,
});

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
  init: () => segments.closed,
  onPropsChange: ({ isGone, name, value }, previous) => {
    const isNews =
      isGone !== previous.isGone ||
      name !== previous.name ||
      value !== previous.value;

    return isNews && (isGone || name !== undefined)
      ? Message.LearnedName()
      : undefined;
  },
  update: {
    ArrivedAnswer: (state) => state.evolve(segments.heard(state)),
    Closed: (state) =>
      state.set({
        ...segments.closed,
        ...Struct.pick(state.model, ["picked"]),
      }),
    FoundOutdated: (state) => state.run(RefreshSegments.make()),
    LearnedName: (state) => state.set(Struct.omit(state.model, ["picked"])),
    LeftField: (state) => state.emit(Events.LeftField()),
    Opened: (state) => state.evolve({ isShown: true }),
    PickedSegment: (state, { key, name }) => {
      const { name: known, value } = state.props;
      const isKnown = key === value && known !== undefined;

      return state
        .evolve({ picked: () => (isKnown ? undefined : { key, name }) })
        .emit(Events.PickedSegment({ key }));
    },
    Searched: (state, { query }) => state.evolve({ query }),
    WantedMore: (state) => state.evolve(segments.more(state)),
  },
  view: (html, { isShown, picked, query }) => {
    const { error, isLabelHidden, isNext, label, name, value } = html.props;
    const { current, version } = html.queries;
    const { i18n } = html.reads;
    const { text } = segmentsTexts(i18n);
    const pickedName = picked?.key === value ? picked.name : undefined;

    return html.div.class("contents").children(
      SearchPicker(html, {
        key: "picker",
        onEmit: {
          Closed: () => Message.Closed(),
          LeftField: () => Message.LeftField(),
          Opened: () => Message.Opened(),
          Picked: (row) =>
            Message.PickedSegment({ key: row.value, name: row.label }),
          Searched: (search) => Message.Searched(search),
          WantedMore: () => Message.WantedMore(),
        },
        props: {
          error,
          isLabelHidden,
          isNext,
          isShown,
          label,
          query,
          found: foundRows({
            i18n,
            query,
            loaded: html.queries,
            rowOf: (row) => ({
              label: row.name,
              note: row.key,
              value: row.key,
            }),
            words: {
              all: (count) => text("count", { count }),
              hits: (found) => text("countOf", found),
              mostShown: (rows) => text("list.mostShown", { rows }),
              noHits: (searched) => text("list.noHits", { query: searched }),
              none: text("list.noneTitle"),
            },
          }),
          picked:
            value === ""
              ? undefined
              : { value, label: name ?? pickedName ?? value },
          placeholder: editorTexts(i18n).text("chooseSegment"),
          searchLabel: text("list.search"),
        },
      }),
      isShown &&
        KeptCurrent(html, {
          newest: version,
          onOutdated: Message.FoundOutdated(),
          shown: current,
        })
    );
  },
});
