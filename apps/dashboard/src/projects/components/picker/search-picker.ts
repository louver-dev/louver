import { isSearch } from "@louver/contracts/list/search";
import { PickField } from "@louver/ui/pick-field";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

import { afterBack } from "#dashboard/components/page-state/open-menus.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { FoundRowsSchema, PickerRowSchema } from "./found-rows.ts";
import { listNotes, longWait } from "./long-wait.ts";
import { PickerLookSchema } from "./look.ts";

const Events = UiSchema.TaggedEnum({
  Closed: {},
  LeftField: {},
  Opened: {},
  Picked: PickerRowSchema.fields,
  Searched: { query: Schema.String },
  WantedMore: {},
});

const Message = UiSchema.TaggedEnum({
  AskedFocus: {},
  BlurredField: {},
  Closed: {},
  HidList: {},
  PassedTime: {},
  Picked: { value: Schema.String },
  PressedEarlyEnter: {},
  ReachedAnswer: {},
  Toggled: { isOpen: Schema.Boolean },
  TypedQuery: { query: Schema.String },
  WantedMore: {},
  WentBack: {},
});

const Field = Html.ref("SearchPicker", "button");

const focusField = HtmlCommand.Focus.make({ ref: Field }).pipe(Command.asNoop);

const Definition = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    isSlow: Schema.Boolean,
    isSubmitted: Schema.Boolean,
  }),
  name: "SearchPicker",
  props: Schema.Struct({
    busy: Schema.optional(
      Schema.Struct({ label: Schema.String, value: Schema.String })
    ),
    error: Schema.optional(Schema.String),
    found: FoundRowsSchema,
    isLabelHidden: Schema.Boolean,
    isNext: Schema.Boolean,
    isShown: Schema.Boolean,
    label: Schema.String,
    look: Schema.optional(PickerLookSchema),
    picked: Schema.optional(PickerRowSchema),
    placeholder: Schema.String,
    query: Schema.String,
    searchLabel: Schema.String,
    staysOpen: Schema.Boolean,
  }),
  reads: { i18n: Texts },
  restore: false,
});

/** Gives `Closed`, `LeftField` and `Opened` to a component that has a message with the same name for each. */
export const listEvents = <Closed, LeftField, Opened>(message: {
  readonly Closed: () => Closed;
  readonly LeftField: () => LeftField;
  readonly Opened: () => Opened;
}) => ({
  Closed: () => message.Closed(),
  LeftField: () => message.LeftField(),
  Opened: () => message.Opened(),
});

const isArriving = (
  { count, isFailed }: typeof FoundRowsSchema.Type,
  isSlow: boolean
) => count === "" && !isSlow && !isFailed;

const pick = Definition.update("Picked", (state, { value }) =>
  Arr.findFirst(state.props.found.rows, (row) => row.value === value).pipe(
    Option.match({
      onNone: () => state.model,
      onSome: ({ label, note }) =>
        state
          .evolve({ isOpen: state.props.staysOpen, isSubmitted: false })
          .emit(Events.Picked({ label, note, value })),
    })
  )
);

const submit = Definition.update("ReachedAnswer", (state) => {
  const { isAnswered, isWaiting, rows } = state.props.found;

  return Arr.head(rows).pipe(
    Option.filter(() => isAnswered),
    Option.match({
      onNone: () =>
        state
          .evolve({ isSubmitted: isWaiting })
          .emit(Events.Searched({ query: state.props.query })),
      onSome: ({ value }) => pick(state, Message.Picked({ value })),
    })
  );
});

const toggle = Definition.update("Toggled", (state, { isOpen }) =>
  isOpen
    ? state.evolve({ isOpen }).emit(Events.Opened())
    : state.evolve({ isOpen, isSubmitted: false }).emit(Events.LeftField())
);

/**
 * A field that opens a list with a search. The caller keeps the `query`, asks the server for the rows
 * that fit, and gives them as `found`. The list says that they load only if it takes long, and Enter
 * waits for the answer to what the person typed. The field gets the focus when it appears with
 * `isNext`, or when that turns true.
 *
 * Load the first rows on `Opened`, and more of them on `WantedMore`. Take `isShown` back to close the
 * list. A pick closes it too, unless it `staysOpen`: then say with `busy` which row is on its way.
 * `Searched` comes when the person types, and again when they press Enter before the answer is there.
 * `LeftField` says that the person left the field or closed the list without a choice, also with Back.
 * Keep the rows and the `query` until `Closed`.
 */
export const SearchPicker = Definition.make({
  init: (state) => {
    const start = state.set({
      isOpen: false,
      isSlow: false,
      isSubmitted: false,
    });

    return state.props.isNext ? start.run(focusField) : start;
  },
  onPropsChange: ({ isNext, isShown }, previous) => {
    if (isNext && !previous.isNext) {
      return Message.AskedFocus();
    }

    return !isShown && previous.isShown ? Message.HidList() : undefined;
  },
  subscriptions: ({ model: { isSubmitted }, props: { found, isShown } }) => [
    afterBack(Message.WentBack()),
    longWait(isShown && found.isWaiting, Message.PassedTime()),
    isSubmitted &&
      !found.isWaiting &&
      Subscription.make("Answer", Stream.succeed(Message.ReachedAnswer())),
  ],
  update: {
    AskedFocus: (state) => state.run(focusField),
    BlurredField: (state) =>
      state.model.isOpen ? state.model : state.emit(Events.LeftField()),
    Closed: (state) =>
      state.model.isOpen
        ? state.model
        : state.evolve({ isSlow: false }).emit(Events.Closed()),
    HidList: (state) =>
      state.set({ isOpen: false, isSlow: false, isSubmitted: false }),
    PassedTime: (state) => state.evolve({ isSlow: true }),
    Picked: pick,
    PressedEarlyEnter: (state) =>
      isSearch(state.props.query)
        ? submit(state, Message.ReachedAnswer())
        : state.model,
    ReachedAnswer: submit,
    Toggled: toggle,
    TypedQuery: (state, { query }) =>
      state
        .evolve({
          isSlow: (isSlow) => isSlow && state.props.found.isWaiting,
          isSubmitted: false,
        })
        .emit(Events.Searched({ query })),
    WantedMore: (state) => state.emit(Events.WantedMore()),
    WentBack: (state) =>
      state.model.isOpen
        ? toggle(state, Message.Toggled({ isOpen: false }))
        : state.model,
  },
  view: (html, { isOpen, isSlow }) => {
    const { busy, error, found, isLabelHidden, label, look } = html.props;
    const { picked, placeholder, query, searchLabel } = html.props;
    const { hasMore, isAnswered } = found;

    return html.div.class("contents").children(
      PickField(html, {
        ...look,
        ...listNotes(found, isSlow),
        busy,
        error,
        isLabelHidden,
        isOpen,
        label,
        picked,
        placeholder,
        closeLabel: html.reads.i18n.text("jump.close"),
        element: html.button.ref(Field).on("blur", Message.BlurredField()),
        isArriving: isArriving(found, isSlow),
        items: found.rows,
        key: "picker",
        onClosed: Message.Closed(),
        onEarlyEnter: isAnswered ? undefined : Message.PressedEarlyEnter(),
        onMore: hasMore ? Message.WantedMore() : undefined,
        onPick: (value) => Message.Picked({ value }),
        onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
        search: {
          label: searchLabel,
          onUpdate: (text) => Message.TypedQuery({ query: text }),
          value: query,
        },
      })
    );
  },
});
