import { describe, it } from "@effect/vitest";
import { Switch } from "@louver/ui/switch";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlScene from "effect/ui/html/testing/HtmlScene";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({ Toggled: { isOn: Schema.Boolean } });

const Notifications = Html.component({
  message: Message,
  model: Schema.Struct({ isOn: Schema.Boolean }),
  name: "Notifications",
  props: Schema.Struct({ isBusy: Schema.Boolean }),
}).make({
  init: () => ({ isOn: false }),
  update: { Toggled: (_state, { isOn }) => ({ isOn }) },
  view: (html, { isOn }) =>
    Switch(html, {
      isOn,
      isBusy: html.props.isBusy,
      label: "Notifications",
      onToggle: (next) => Message.Toggled({ isOn: next }),
    }),
});

const control = HtmlLocator.role("switch", { name: "Notifications" });

describe(Switch, () => {
  it.effect("turns on with a press", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Notifications, { isBusy: false });

      scene.click(control).expect(control).toBeChecked();
    })
  );

  it.effect("takes no press while it is busy, and stays in the tab order", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Notifications, { isBusy: true });

      scene.expect(control).toHaveAttributes({
        "aria-busy": "true",
        "aria-readonly": "true",
        disabled: false,
      });
    })
  );
});
