import { PeoplePurposeSchema } from "@louver/contracts/list/users/people";
import type { PeopleQuestionSchema } from "@louver/contracts/list/users/people";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { RetriedSearch } from "#dashboard/projects/components/kept-current.ts";
import { nameOf } from "#dashboard/projects/name-of.ts";
import { FindNames } from "#dashboard/projects/queries/project/find-names.ts";
import { FindPeople } from "#dashboard/projects/queries/project/find-people.ts";
import { peopleTexts } from "#dashboard/texts/areas/people/people-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { PickerRowSchema, foundRows, pickerRows } from "./found-rows.ts";
import { SearchPicker } from "./search-picker.ts";

const Events = UiSchema.TaggedEnum({
  Picked: { label: Schema.String, value: Schema.String },
});

const Message = UiSchema.TaggedEnum({
  ArrivedAnswer: {},
  Closed: {},
  Opened: { chosen: Schema.optional(PickerRowSchema) },
  Picked: PickerRowSchema.fields,
  Searched: { query: Schema.String },
  WaitedLong: {},
  WantedMore: {},
});

const RefreshPeople = loadAgain("people/RefreshPeople", FindNames, FindPeople);

const people = pickerRows({
  query: FindPeople,
  questionOf: (
    {
      props: { purpose },
      reads: { i18n },
    }: {
      readonly props: Pick<typeof PeopleQuestionSchema.Type, "purpose">;
      readonly reads: {
        readonly i18n: Pick<typeof PeopleQuestionSchema.Type, "language">;
      };
    },
    query
  ) => ({ purpose, query, language: i18n.language }),
});

type Row = typeof PickerRowSchema.Type;

const rowAbove = (
  {
    chosen,
    isShown,
  }: { readonly chosen?: Row | undefined; readonly isShown: boolean },
  shown: Row | undefined
) => (isShown && chosen?.value !== shown?.value ? chosen : shown);

const withRow = (rows: readonly Row[], row: Row | undefined) =>
  row === undefined
    ? rows
    : [
        ...Arr.map(rows, (other) => (other.value === row.value ? row : other)),
        row,
      ];

const PropsSchema = Schema.Struct({
  error: Schema.optional(Schema.String),
  label: Schema.String,
  name: Schema.optional(Schema.String),
  purpose: PeoplePurposeSchema,
  top: Schema.Array(PickerRowSchema),
  value: Schema.String,
});

/**
 * A field for a person, with a search on the server. The `purpose` decides who can be found. `value`
 * is the id of the picked person, or an empty text, and `name` their name if the page knows it.
 * Without it, the field asks for the name. The rows in `top`, and then the picked person, stand above
 * the others while nobody types.
 */
export const PersonPicker = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    ...people.model,
    chosen: Schema.optional(PickerRowSchema),
    picked: Schema.optional(PickerRowSchema),
  }),
  name: "PersonPicker",
  props: PropsSchema,
  queries: {
    ...people.queries(() => Message.ArrivedAnswer()),
    names: {
      args: ({ model: { picked }, props: { name, purpose, value } }) =>
        value === "" || name !== undefined || picked?.value === value
          ? undefined
          : { ids: [value], purpose },
      query: FindNames,
    },
  },
  reads: { i18n: Texts },
  restore: ({ picked }) => ({ ...people.closed, picked }),
}).make({
  init: () => people.closed,
  update: {
    ArrivedAnswer: (state) => state.evolve(people.heard(state)),
    Closed: (state) =>
      state.set({ ...people.closed, picked: state.model.picked }),
    Opened: (state, { chosen }) =>
      state.evolve({ chosen: () => chosen, isShown: true }),
    Picked: (state, { label, note, value }) =>
      state
        .evolve({ picked: () => ({ label, note, value }) })
        .emit(Events.Picked({ label, value })),
    Searched: (state, { query }) => state.evolve({ query }),
    WaitedLong: (state) => state.run(RefreshPeople.make()),
    WantedMore: (state) => state.evolve(people.more(state)),
  },
  view: (html, model) => {
    const { isShown, picked, query } = model;
    const { error, label, name, purpose, top, value } = html.props;
    const { current, names } = html.queries;
    const { i18n } = html.reads;
    const { text } = peopleTexts(i18n);
    const isNew = PeoplePurposeSchema.guards.NewMember(purpose);

    const askedName = () =>
      AsyncResult.value(names).pipe(
        Option.match({
          onNone: () => i18n.text("unavailable.loading"),
          onSome: (known) => nameOf(known, i18n)(value),
        })
      );

    const pickedRow =
      picked?.value === value
        ? { ...picked, label: name ?? picked.label }
        : { value, label: name ?? askedName() };

    const shown = value === "" && top.length === 0 ? undefined : pickedRow;

    return html.div.class("contents").children(
      SearchPicker(html, {
        key: "picker",
        onEmit: {
          Closed: () => Message.Closed(),
          LeftField: Fn.constUndefined,
          Opened: () => Message.Opened({ chosen: shown }),
          Picked: (row) => Message.Picked(row),
          Searched: (search) => Message.Searched(search),
          WantedMore: () => Message.WantedMore(),
        },
        props: {
          error,
          isShown,
          label,
          query,
          found: foundRows({
            i18n,
            query,
            loaded: html.queries,
            rowOf: ({ email, id, name: rowName }) => ({
              label: rowName,
              note: email,
              value: id,
            }),
            top: withRow(top, rowAbove(model, shown)),
            words: {
              all: (count) => text("count", { count }),
              hits: (found) => text("countOf", found),
              mostShown: (rows) => text("mostShown", { rows }),
              noHits: (searched) =>
                text(isNew ? "noHitsInEmail" : "noHits", { query: searched }),
              none: text("none"),
            },
          }),
          isLabelHidden: false,
          isNext: false,
          picked: shown,
          placeholder: text("choose"),
          searchLabel: text("search"),
        },
      }),
      RetriedSearch(html, {
        onRetry: Message.WaitedLong(),
        results: [current, names],
      })
    );
  },
});
