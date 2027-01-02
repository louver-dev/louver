import { describe, it } from "@effect/vitest";
import { Button, IconButton, ThemeButton } from "@louver/ui/button";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlScene from "effect/ui/html/testing/HtmlScene";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({ PressedSave: {} });

const Editor = Html.component({
  message: Message,
  model: Schema.Struct({ presses: Schema.Int }),
  name: "Editor",
  props: Schema.Struct({ busy: Schema.Boolean }),
}).make({
  init: () => ({ presses: 0 }),
  update: {
    PressedSave: (state) => state.evolve({ presses: (presses) => presses + 1 }),
  },
  view: (html, { presses }) =>
    html.div(
      Button(html, {
        busy: html.props.busy,
        onPress: Message.PressedSave(),
      }).children("Save"),
      Button(html, {
        element: html.button.attr("tabindex", "-1"),
      }).children("Clear"),
      IconButton(html, { icon: "close", label: "Close" }),
      ThemeButton(html, {
        dark: "Dark view",
        light: "Light view",
        onPress: Message.PressedSave(),
      }),
      html.p.attr("role", "status").children(`Saved ${presses} times`)
    ),
});

const inField = HtmlLocator.role("button", { name: "Clear" });
const save = HtmlLocator.role("button", { name: "Save" });
const status = HtmlLocator.role("status");

describe(Button, () => {
  it.effect("sends the press", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Editor, { busy: false });

      scene.click(save).expect(status).toHaveText("Saved 1 times");
    })
  );

  it.effect("gives every button a tabindex, so that a click focuses it", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Editor, { busy: false });

      Arr.forEach(["Save", "Close", /Dark view/u], (name) => {
        scene
          .expect(HtmlLocator.role("button", { name }))
          .toHaveAttributes({ tabindex: "0" });
      });
    })
  );

  it.effect("keeps a tabindex that its element has", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Editor, { busy: false });

      scene.expect(inField).toHaveAttributes({ tabindex: "-1" });
    })
  );

  it.effect(
    "ignores a press while it is busy, and stays in the tab order",
    () =>
      Effect.gen(function* () {
        const scene = yield* HtmlScene.make(Editor, { busy: true });

        scene
          .expect(save)
          .toHaveAttributes({ "aria-disabled": "true", disabled: false })
          .click(save)
          .expectIgnored()
          .expect(status)
          .toHaveText("Saved 0 times");
      })
  );
});
