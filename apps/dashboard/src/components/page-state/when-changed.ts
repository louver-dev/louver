import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

const Events = UiSchema.TaggedEnum({ ChangedValue: {} });

/**
 * Emits `ChangedValue` when it gets another `value`, and draws nothing. The state of a page has all
 * props of a component with `onPropsChange`. A component with large props puts this one into its
 * view instead, so that the state has only the `value`.
 */
export const WhenChanged = Html.component({
  events: Events,
  message: Events,
  model: Schema.Struct({}),
  name: "WhenChanged",
  props: Schema.Struct({
    value: Schema.Union([Schema.Boolean, Schema.Finite, Schema.String]),
  }),
}).make({
  init: () => ({}),
  onPropsChange: (props, previous) =>
    props.value === previous.value ? undefined : Events.ChangedValue(),
  update: { ChangedValue: (state) => state.emit(Events.ChangedValue()) },
  view: (html) => html.span.class("hidden"),
});
