import { FlagQuestionSchema } from "@louver/contracts/flag/list/question";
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
  FocusedFlag: { place: Schema.Natural },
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

const MoreButton = Html.ref("MoreFlags", "button");

/**
 * What stands below the first flags of a list that go on: room for the flags that are still to come,
 * and a button for the keyboard. `count` flags of the `question` are there, `asked` is how many the
 * page asked for, and `left` how many it can still get.
 *
 * `WantedMore` asks for more flags, and can come several times. `FocusedFlag` moves the focus to the
 * flag at this place, the first one that is new. It comes only when the person asked with the button
 * and stayed there.
 */
export const MoreFlags = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    isOnButton: Schema.Boolean,
    isWaiting: Schema.Boolean,
  }),
  name: "MoreFlags",
  props: Schema.Struct({
    asked: Schema.Natural,
    count: Schema.Natural,
    left: Schema.Natural,
    question: FlagQuestionSchema,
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
        ? arrived.emit(Events.FocusedFlag({ place }))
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
    const { count, left, question } = html.props;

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
          .children(i18n.text("flags.more")),
        html.svg
          .key(`${count} ${question.query}`)
          .attrs({ "aria-hidden": "true", height: `${left}em` })
          .class("block w-full empty-rows")
          .onMount(
            HtmlMount.OnScreen({ rootMargin: "800px 0px" }).pipe(
              Mount.map((isNear) => Message.NearedEnd({ isNear }))
            )
          ),
      ]
    );
  },
});
