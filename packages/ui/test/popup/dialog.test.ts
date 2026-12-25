import { layer } from "@effect/vitest";
import { Button } from "@louver/ui/button";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({
  ToggledDialog: { isOpen: Schema.Boolean },
});

const Page = Html.component({
  message: Message,
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  name: "Page",
  props: Schema.Struct({
    isLocked: Schema.optionalKey(Schema.Boolean),
    isQuestion: Schema.optionalKey(Schema.Boolean),
  }),
}).make({
  init: () => ({ isOpen: false }),
  update: { ToggledDialog: (state, { isOpen }) => state.evolve({ isOpen }) },
  view: (html, { isOpen }) =>
    Dialog(html, {
      isOpen,
      children: (close) => [
        html.input.attr("aria-label", "Name"),
        DialogActions(html).children(
          Button(html, { element: close }).children("Cancel")
        ),
      ],
      isLocked: html.props.isLocked,
      isQuestion: html.props.isQuestion,
      onToggle: (isNextOpen) => Message.ToggledDialog({ isOpen: isNextOpen }),
      title: "Delete the flag?",
      trigger: (open) => Button(html, { element: open }).children("Open"),
    }),
});

const beside = Locator.attr("data-dialog-backdrop");
const cancel = HtmlLocator.role("button", { name: "Cancel" });
const dialog = HtmlLocator.role("dialog", { name: "Delete the flag?" });
const open = HtmlLocator.role("button", { name: "Open" });

const question = HtmlLocator.role("alertdialog", {
  name: "Delete the flag?",
});

layer(TestHost.layer(), { buildPerTest: true })("Dialog", (it) => {
  it.effect("closes after a press beside it", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Page, {});

      yield* play.click(open);

      yield* play.expect(dialog).toExist();

      yield* play.click(beside);

      yield* play.expect(dialog).toBeAbsent();
    })
  );

  it.effect("leaves the first level of headings to the page", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Page, {});

      yield* play.click(open);

      yield* play
        .expect(HtmlLocator.role("heading", { level: 2 }))
        .toHaveText("Delete the flag?");
    })
  );

  it.effect("closes only from its button while it is locked", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Page, { isLocked: true });

      yield* play.click(open);

      yield* play.click(beside);

      yield* play.expect(dialog).toExist();

      yield* play.click(cancel);

      yield* play.expect(dialog).toBeAbsent();
    })
  );

  it.effect("starts a question on the answer that changes nothing", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Page, { isQuestion: true });

      yield* play.click(open);

      yield* play.click(beside);

      yield* play.expect(question).toExist();

      yield* play.expect(cancel).toHaveAttribute("autofocus");
    })
  );
});
