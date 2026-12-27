import { describe, it } from "@effect/vitest";
import { Check, Choices } from "@louver/ui/choices";
import * as Arr from "effect/Array";
import * as Bool from "effect/Boolean";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlScene from "effect/ui/html/testing/HtmlScene";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({
  PickedSize: { size: Schema.String },
  ToggledGift: {},
});

const sizes = ["small", "large"];

const Sizes = Html.component({
  message: Message,
  model: Schema.Struct({ isGift: Schema.Boolean, size: Schema.String }),
  name: "Sizes",
}).make({
  init: () => ({ isGift: false, size: "small" }),
  update: {
    PickedSize: (state, { size }) => state.evolve({ size }),
    ToggledGift: (state) => state.evolve({ isGift: Bool.not }),
  },
  view: (html, { isGift, size }) =>
    html.div(
      Choices(html, {
        items: Arr.map(sizes, (value) => ({
          isPicked: value === size,
          label: value,
          value,
        })),
        label: "Size",
        name: "size",
        onPick: (value) => Message.PickedSize({ size: value }),
      }),
      Check(html, {
        hint: "We wrap it for you.",
        isPicked: isGift,
        label: "A gift",
        onPick: Message.ToggledGift(),
      })
    ),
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

  it.effect("switches one option on, whose name has the hint", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Sizes, {});
      const gift = role("checkbox", { name: "A gift We wrap it for you." });

      scene
        .expect(gift)
        .toBeChecked(false)
        .click(gift)
        .expect(gift)
        .toBeChecked();
    })
  );
});
