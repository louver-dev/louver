import { layer } from "@effect/vitest";
import { SortableRows } from "@louver/ui/sortable-rows";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({ SwappedLast: {} });

const Steps = Html.component({
  message: Message,
  model: Schema.Struct({ steps: Schema.Array(Schema.String) }),
  name: "Steps",
}).make({
  init: () => ({ steps: ["cart", "address", "payment"] }),
  update: {
    SwappedLast: (state) =>
      state.evolve({ steps: ["cart", "payment", "address"] }),
  },
  view: (html, { steps }) =>
    SortableRows(html, {
      announce: ({ count, event, id, place }) =>
        `${id} ${event}: ${place} of ${count}`,
      handleLabel: (id) => `Move ${id}`,
      items: steps,
      key: "steps",
      onMove: () => Message.SwappedLast(),
      rows: ({ handle, item }) =>
        Arr.map(steps, (step, index) =>
          item(step).children(handle(step, `${index + 1}`))
        ),
    }),
});

const handle = HtmlLocator.role("button", { name: "Move payment" });
const news = HtmlLocator.role("status");

layer(TestHost.layer(), { buildPerTest: true })("SortableRows", (it) => {
  it.effect("moves a row with the keyboard and says where it is", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Steps, {});

      yield* play.click(handle);

      yield* play.expect(news).toHaveText("payment pickedUp: 3 of 3");

      yield* play.keydown(handle, "ArrowUp");

      yield* play.click(handle);

      yield* play.expect(news).toHaveText("payment dropped: 2 of 3");

      yield* play.expect(handle).toHaveText("2");
    })
  );
});
