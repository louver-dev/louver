import { describe, it } from "@effect/vitest";
import { RadioList } from "@louver/ui/radio-list";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlScene from "effect/ui/html/testing/HtmlScene";
import * as UiSchema from "effect/ui/UiSchema";

const SpeedSchema = Schema.Literals(["express", "normal"]);

const Message = UiSchema.TaggedEnum({ PickedSpeed: { speed: SpeedSchema } });

const Speeds = Html.component({
  message: Message,
  model: Schema.Struct({ speed: SpeedSchema }),
  name: "Speeds",
}).make({
  init: () => ({ speed: "normal" }),
  update: { PickedSpeed: (state, { speed }) => state.evolve({ speed }) },
  view: (html, { speed }) =>
    RadioList(html, {
      items: [
        { hint: "Takes three days.", label: "Normal", value: "normal" },
        { hint: "Is there tomorrow.", label: "Express", value: "express" },
      ],
      label: "Delivery",
      name: "speed",
      onPick: (picked) => Message.PickedSpeed({ speed: picked }),
      value: speed,
    }),
});

const { role } = HtmlLocator;

const normal = role("radio", { name: "Normal Takes three days." });
const express = role("radio", { name: "Express Is there tomorrow." });

describe(RadioList, () => {
  it.effect("moves the pick to another option, whose name has the hint", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Speeds, {});

      scene
        .expect(role("group", { name: "Delivery" }))
        .toExist()
        .expect(normal)
        .toBeChecked()
        .click(express)
        .expect(express)
        .toBeChecked()
        .expect(normal)
        .toBeChecked(false);
    })
  );
});
