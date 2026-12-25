import { layer } from "@effect/vitest";
import { SearchMenu } from "@louver/ui/search-menu";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({
  Picked: { fruit: Schema.String },
  Toggled: { isOpen: Schema.Boolean },
  Typed: { query: Schema.String },
});

const fruits = ["Apple", "Pear", "Pineapple"];

const Fruits = Html.component({
  message: Message,
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    picked: Schema.String,
    query: Schema.String,
  }),
  name: "Fruits",
}).make({
  init: () => ({ isOpen: false, picked: "nothing", query: "" }),
  update: {
    Picked: (state, { fruit }) => state.evolve({ picked: fruit }),
    Toggled: (state, { isOpen }) => state.evolve({ isOpen }),
    Typed: (state, { query }) => state.evolve({ query }),
  },
  view: (html, { isOpen, picked, query }) =>
    html.div(
      SearchMenu(html, {
        isOpen,
        closeLabel: "Close",
        groups: [
          {
            items: Arr.map(
              Arr.filter(fruits, Str.includes(query)),
              (fruit) => ({ content: [fruit], label: fruit, value: fruit })
            ),
          },
        ],
        label: "Go to a fruit",
        none: "No fruit fits",
        onPick: (fruit) => Message.Picked({ fruit }),
        onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
        onUpdate: (text) => Message.Typed({ query: text }),
        value: query,
      }),
      html.p.children(`Picked ${picked}`)
    ),
});

const { role } = HtmlLocator;
const input = role("combobox", { name: "Go to a fruit" });

layer(TestHost.layer(), { buildPerTest: true })("SearchMenu", (it) => {
  it.effect("picks the first result with Enter, and keeps the text", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Fruits, {});

      yield* play.type(input, "Pi");

      yield* play.expect(role("option", { name: "Apple" })).toBeAbsent();

      yield* play.keydown(input, "Enter");

      yield* play.expect(Locator.text("Picked Pineapple")).toExist();

      yield* play.expect(input).toHaveAttribute("aria-expanded", "false");

      yield* play.expect(input).toHaveValue("Pi");
    })
  );

  it.effect("says so when there is no result", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Fruits, {});

      yield* play.type(input, "Plum");

      yield* play.expect(Locator.text("No fruit fits")).toExist();
    })
  );
});
