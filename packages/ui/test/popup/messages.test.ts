import { layer } from "@effect/vitest";
import { Messages } from "@louver/ui/messages";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({
  ClosedMessage: { id: Schema.String },
  PressedFail: {},
  PressedRetry: {},
});

const ids = ["save", "load"];

const Page = Html.component({
  message: Message,
  model: Schema.Struct({ open: Schema.Array(Schema.String) }),
  name: "Page",
}).make({
  init: () => ({ open: [] }),
  update: {
    ClosedMessage: (state, { id }) =>
      state.evolve({ open: Arr.filter((one) => one !== id) }),
    PressedFail: (state) => state.evolve({ open: ids }),
    PressedRetry: (state) => state.evolve({ open: ["save"] }),
  },
  view: (html, { open }) =>
    html.div(
      html.button.on("click", Message.PressedFail()).children("Fail"),
      html.button.on("click", Message.PressedRetry()).children("Retry"),
      Messages(html, {
        close: "Close the message",
        label: "Messages",
        messages: Arr.map(ids, (id) => ({
          id,
          details: html.code.children(`ID of ${id}`),
          isOpen: Arr.contains(open, id),
          text: `Could not ${id}`,
        })),
        onClose: (id) => Message.ClosedMessage({ id }),
      })
    ),
});

const button = (name: string) => HtmlLocator.role("button", { name });

const message = (name: string) => HtmlLocator.role("dialog", { name });

const failed = Effect.gen(function* () {
  const play = yield* HtmlPlay.make(Page, {});

  yield* play.click(button("Fail"));

  return play;
});

layer(TestHost.layer(), { buildPerTest: true })("Messages", (test) => {
  test.effect("closes only the message that the person closes", () =>
    Effect.gen(function* () {
      const play = yield* failed;

      yield* play.click(
        button("Close the message").pipe(
          Locator.inside(message("Could not save"))
        )
      );

      yield* play.expect(message("Could not save")).toBeAbsent();

      yield* play.expect(message("Could not load")).toHaveText(/ID of load/u);
    })
  );

  test.effect("hides a message that the caller closes", () =>
    Effect.gen(function* () {
      const play = yield* failed;

      yield* play.click(button("Retry"));

      yield* play.expect(message("Could not save")).toExist();

      yield* play.expect(HtmlLocator.role("dialog")).toHaveCount(1);
    })
  );

  test.effect("shows a closed message again", () =>
    Effect.gen(function* () {
      const play = yield* failed;

      yield* play.click(button("Retry"));

      yield* play.click(button("Fail"));

      yield* play.expect(message("Could not load")).toHaveText(/ID of load/u);
    })
  );
});
