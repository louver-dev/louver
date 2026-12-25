import { layer } from "@effect/vitest";
import { SegmentedControl } from "@louver/ui/segmented-control";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";

const SizeSchema = Schema.Literals(["small", "large"]);

const Message = UiSchema.TaggedEnum({ PickedSize: { size: SizeSchema } });

const Sizes = Html.component({
  message: Message,
  model: Schema.Struct({ size: SizeSchema }),
  name: "Sizes",
}).make({
  init: () => ({ size: "small" }),
  update: { PickedSize: (state, { size }) => state.evolve({ size }) },
  view: (html, { size }) =>
    html.div(
      SegmentedControl(html, {
        items: [
          { label: "Small", value: "small" },
          { label: "Large", value: "large" },
        ],
        label: "Size",
        onPick: (picked) => Message.PickedSize({ size: picked }),
        value: size,
      })
    ),
});

const large = HtmlLocator.role("button", { name: "Large" });
const small = HtmlLocator.role("button", { name: "Small" });

layer(TestHost.layer(), { buildPerTest: true })("SegmentedControl", (it) => {
  it.effect("always has one choice", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Sizes, {});

      yield* play.click(large);

      yield* play.expect(large).toHaveAttribute("aria-pressed", "true");

      yield* play.expect(small).toHaveAttribute("aria-pressed", "false");

      yield* play.click(large);

      yield* play.expect(large).toHaveAttribute("aria-pressed", "true");
    })
  );
});
