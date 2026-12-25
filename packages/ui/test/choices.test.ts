import { describe, it } from "@effect/vitest";
import { Choices } from "@louver/ui/choices";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlScene from "effect/ui/html/testing/HtmlScene";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({ Picked: { size: Schema.String } });

const sizes = ["small", "large"];

const Sizes = Html.component({
  message: Message,
  model: Schema.Struct({ size: Schema.String }),
  name: "Sizes",
}).make({
  init: () => ({ size: "small" }),
  update: { Picked: (state, { size }) => state.evolve({ size }) },
  view: (html, { size }) =>
    Choices(html, {
      items: Arr.map(sizes, (value) => ({
        isPicked: value === size,
        label: value,
        value,
      })),
      label: "Size",
      name: "size",
      onPick: (value) => Message.Picked({ size: value }),
    }),
});

const { role } = HtmlLocator;

describe(Choices, () => {
  it.effect("moves the pick", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Sizes, {});

      scene
        .expect(role("group", { name: "Size" }))
        .toExist()
        .click(role("radio", { name: "large" }))
        .expect(role("radio", { name: "large" }))
        .toBeChecked()
        .expect(role("radio", { name: "small" }))
        .toBeChecked(false);
    })
  );
});
