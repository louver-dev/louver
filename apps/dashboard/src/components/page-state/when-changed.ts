import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

const Changed = UiSchema.TaggedEnum({ Changed: {} });

/**
 * Emits `Changed` when it gets another `value`, and draws nothing. The state of a page has all
 * props of a component with `onPropsChange`. A component with large props puts this one into its
 * view instead, so that the state has only the `value`.
 */
export const WhenChanged = Html.component({
  events: Changed,
  message: Changed,
  model: Schema.Struct({}),
  name: "WhenChanged",
  props: Schema.Struct({
    value: Schema.Union([Schema.Boolean, Schema.Finite, Schema.String]),
  }),
}).make({
  init: () => ({}),
  onPropsChange: (props, previous) =>
    props.value === previous.value ? undefined : Changed.Changed(),
  update: { Changed: (state) => state.emit(Changed.Changed()) },
  view: (html) => html.span.class("hidden"),
});
