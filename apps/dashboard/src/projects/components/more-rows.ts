import { mostRows } from "@louver/contracts/list/answer";
import { ListQuestionSchema } from "@louver/contracts/list/question";
import { Button } from "@louver/ui/button";
import * as Equal from "effect/Equal";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";

import { BusyStatus } from "#dashboard/components/form/busy-status.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Events = UiSchema.TaggedEnum({
  FocusedRow: { place: Schema.Natural },
  WantedMore: {},
});

const Message = UiSchema.TaggedEnum({
  ArrivedList: {},
  ArrivedRows: { place: Schema.Natural },
  BlurredButton: {},
  FocusedButton: {},
  NearedEnd: { isNear: Schema.Boolean },
  PressedMore: {},
});

const MoreButton = Html.ref("MoreRows", "button");

/**
 * What stands below the first rows of a list that goes on: room for the rows that are still to come,
 * and a button for the keyboard. So the scroll bar and a saved place stay right. When the page can
 * not get more rows, it says how to find the rest.
 *
 * `WantedMore` asks for more rows, and can come several times. `FocusedRow` moves the focus to the
 * row at this place, the first one that is new. It comes only when the person asked with the button
 * and stayed there.
 */
export const MoreRows = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    isOnButton: Schema.Boolean,
    isWaiting: Schema.Boolean,
  }),
  name: "MoreRows",
  props: Schema.Struct({
    /** How many rows the page asked for. */
    asked: Schema.Natural,
    /** How many rows are there. */
    count: Schema.Natural,
    /** What stands below a list that is too long for the page. */
    end: Schema.String,
    /** How many rows the whole list has. */
    found: Schema.Natural,
    /** The name of the button, such as "Show more flags". */
    more: Schema.String,
    /** The question that the rows answer. */
    question: ListQuestionSchema,
    /** The usual height of a row, as a font size, such as `text-[4rem]`. */
    rowLook: Schema.String,
  }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ isOnButton: false, isWaiting: false }),
  onPropsChange: (props, previous) => {
    if (!Equal.equals(props.question, previous.question)) {
      return Message.ArrivedList();
    }

    return props.asked > previous.asked
      ? Message.ArrivedRows({
          place: Math.min(previous.count, props.count - 1),
        })
      : undefined;
  },
  update: {
    ArrivedList: (state) => state.evolve({ isWaiting: false }),
    ArrivedRows: (state, { place }) => {
      const { isOnButton, isWaiting } = state.model;
      const arrived = state.evolve({ isWaiting: false });

      return isOnButton && isWaiting
        ? arrived.emit(Events.FocusedRow({ place }))
        : arrived;
    },
    BlurredButton: (state) => state.evolve({ isOnButton: false }),
    FocusedButton: (state) => state.evolve({ isOnButton: true }),
    NearedEnd: (state, { isNear }) =>
      isNear ? state.emit(Events.WantedMore()) : state.model,
    PressedMore: (state) =>
      state
        .evolve({ isWaiting: true })
        .run(HtmlCommand.focus(MoreButton, () => Component.noop))
        .emit(Events.WantedMore()),
  },
  view: (html, { isWaiting }) => {
    const { i18n } = html.reads;
    const { asked, count, end, found, more, question, rowLook } = html.props;
    const isFull = asked === mostRows;
    const left = isFull ? 0 : Math.min(found, mostRows) - count;

    return html.div.class("[overflow-anchor:none]").children(
      left > 0 && [
        BusyStatus(html, { i18n, isBusy: isWaiting }),
        Button(html, {
          busy: isWaiting,
          element: html.button
            .ref(MoreButton)
            .on("focus", Message.FocusedButton())
            .on("blur", Message.BlurredButton()),
          onPress: Message.PressedMore(),
        })
          .class("not-focus-visible:sr-only m-2")
          .children(more),
        html.svg
          .key(`${count} ${question.query}`)
          .attrs({ "aria-hidden": "true", height: `${left}em` })
          .class("block w-full empty-rows", rowLook)
          .onMount(
            HtmlMount.OnScreen({ rootMargin: "800px 0px" }).pipe(
              Mount.map((isNear) => Message.NearedEnd({ isNear }))
            )
          ),
      ],
      isFull &&
        found > count &&
        html.p.class("px-6 py-3.5 max-tablet:px-4").children(end)
    );
  },
});
