import { layer } from "@effect/vitest";
import { Drawer } from "@louver/ui/drawer";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({
  ToggledDrawer: { isOpen: Schema.Boolean },
});

const Page = Html.component({
  message: Message,
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  name: "Page",
}).make({
  init: () => ({ isOpen: false }),
  update: { ToggledDrawer: (state, { isOpen }) => state.evolve({ isOpen }) },
  view: (html, { isOpen }) =>
    Drawer(html, {
      isOpen,
      children: (close) => [
        close.children("Close"),
        html.a.attr("href", "/flags").children("Flags"),
      ],
      label: "Menu",
      onToggle: (isNextOpen) => Message.ToggledDrawer({ isOpen: isNextOpen }),
      trigger: (open) => open.children("Open"),
    }),
});

const open = HtmlLocator.role("button", { name: "Open" });
const drawer = HtmlLocator.role("dialog", { name: "Menu" });

layer(TestHost.layer(), { buildPerTest: true })("Drawer", (it) => {
  it.effect("opens from its button and closes from inside", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Page, {});

      yield* play.expect(drawer).toBeAbsent();

      yield* play.click(open);

      yield* play.expect(drawer).toExist();

      yield* play.click(HtmlLocator.role("button", { name: "Close" }));

      yield* play.expect(drawer).toBeAbsent();
    })
  );
});
