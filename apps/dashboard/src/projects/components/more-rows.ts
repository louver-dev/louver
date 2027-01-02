import { mostRows } from "@louver/contracts/list/answer";
import { SearchQuestionSchema } from "@louver/contracts/list/question";
import { Button } from "@louver/ui/button";
import * as Equal from "effect/Equal";
import * as Hash from "effect/Hash";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as Mount from "effect/ui/Mount";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { BusyStatus } from "#dashboard/components/form/busy-status.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { KeepRoom } from "./keep-room.ts";

const Events = UiSchema.TaggedEnum({
  FocusedRow: { place: Schema.Natural },
  WantedMore: {},
});

const Message = UiSchema.TaggedEnum({
  ArrivedList: {},
  ArrivedRows: { place: Schema.Natural },
  BlurredButton: {},
  FocusedButton: {},
  MadeRoom: {},
  NearedEnd: { isNear: Schema.Boolean },
  PressedMore: {},
});

const rowsLeft = ({
  asked,
  count,
  found,
}: {
  readonly asked: number;
  readonly count: number;
  readonly found: number;
}) => (asked === mostRows ? 0 : Math.min(found, mostRows) - count);

const MoreButton = Html.ref("MoreRows", "button");

const RowsToCome = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    hasRoom: Schema.Boolean,
    isOnButton: Schema.Boolean,
    isWaiting: Schema.Boolean,
  }),
  name: "MoreRows",
  props: Schema.Struct({
    asked: Schema.Natural,
    count: Schema.Natural,
    end: Schema.String,
    found: Schema.Natural,
    more: Schema.String,
    question: SearchQuestionSchema,
    rowLook: Schema.String,
  }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ hasRoom: false, isOnButton: false, isWaiting: false }),
  onPropsChange: (props, previous) => {
    if (!Equal.equals(props.question, previous.question)) {
      return Message.ArrivedList();
    }

    if (props.asked > previous.asked) {
      return Message.ArrivedRows({
        place: Math.min(previous.count, props.count - 1),
      });
    }

    return rowsLeft(props) > 0 ? undefined : Message.ArrivedList();
  },
  subscriptions: ({ model }) => [!model.hasRoom && Router.unsettled],
  update: {
    ArrivedList: (state) =>
      state.evolve({
        isOnButton: (isOnButton) => isOnButton && rowsLeft(state.props) > 0,
        isWaiting: false,
      }),
    ArrivedRows: (state, { place }) => {
      const { isOnButton, isWaiting } = state.model;
      const arrived = state.evolve({ isWaiting: false });
      const isLeaving = isWaiting || rowsLeft(state.props) <= 0;

      return isOnButton && isLeaving
        ? arrived
            .evolve({ isOnButton: false })
            .emit(Events.FocusedRow({ place }))
        : arrived;
    },
    BlurredButton: (state) => state.evolve({ isOnButton: false }),
    FocusedButton: (state) => state.evolve({ isOnButton: true }),
    MadeRoom: (state) => state.evolve({ hasRoom: true }),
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
    const left = rowsLeft(html.props);

    return html.div
      .class("flex grow flex-col [overflow-anchor:none]")
      .onMount(
        KeepRoom({ question: Hash.hash([more, question]) }).pipe(
          Mount.map(() => Message.MadeRoom())
        )
      )
      .children(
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
            .class("not-focus-visible:sr-only m-2 self-start")
            .children(more),
          html.svg
            .key(`${count} ${question.query}`)
            .attrs({ "aria-hidden": "true", height: `${left}em` })
            .class("block w-full shrink-0 grow empty-rows", rowLook)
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

/**
 * What stands below the first rows of a list that goes on: room for the rows that are still to come,
 * so that the scroll bar and a saved place stay right, and a button for the keyboard. When the page
 * can not get more rows, it says how to find the rest. `page` is what the server answered.
 *
 * Take `PagedRows` for a list in a `Table`, which has it already.
 */
export const MoreRows = <M>(
  html: Html.H<M>,
  options: {
    /** What stands below a list that is too long for the page. */
    readonly end: string;
    /** The name of the button, such as "Show more flags". */
    readonly more: string;
    /** The focus has to go to the row at this place, the first one that is new. It comes only when the person is on the button, and asked with it or the last rows came, which take it away. */
    readonly onFocus: (place: number) => M;
    /** The list needs more rows. It can come several times. */
    readonly onMore: M;
    readonly page: {
      readonly asked: number;
      readonly count: number;
      readonly question: typeof SearchQuestionSchema.Type;
      readonly rows: readonly unknown[];
    };
    /** The usual height of a row, as a font size, such as `text-[4rem]`. */
    readonly rowLook: string;
  }
) => {
  const { end, more, onFocus, onMore, page, rowLook } = options;
  const { asked, count: found, question, rows } = page;

  return RowsToCome(html, {
    onEmit: {
      FocusedRow: ({ place }) => onFocus(place),
      WantedMore: () => onMore,
    },
    props: { count: rows.length, asked, end, found, more, question, rowLook },
  });
};
