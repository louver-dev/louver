import { layer } from "@effect/vitest";
import { SearchMenu } from "@louver/ui/search-menu";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as HtmlScene from "effect/ui/html/testing/HtmlScene";
import * as Combobox from "effect/ui/kit/Combobox";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({
  Closed: {},
  EnteredEarly: {},
  PickedFruit: { fruit: Schema.String },
  Submitted: {},
  Toggled: { isOpen: Schema.Boolean },
  TypedQuery: { query: Schema.String },
});

const fruits = ["Apple", "Pear", "Pineapple"];

const Fruits = Html.component({
  message: Message,
  model: Schema.Struct({
    isGone: Schema.Boolean,
    isOpen: Schema.Boolean,
    picked: Schema.String,
    query: Schema.String,
  }),
  name: "Fruits",
  props: Schema.Struct({ isLate: Schema.Boolean }),
}).make({
  init: () => ({ isGone: false, isOpen: false, picked: "nothing", query: "" }),
  update: {
    Closed: (state) => state.evolve({ isGone: true }),
    EnteredEarly: (state) => state.evolve({ picked: "the next result" }),
    PickedFruit: (state, { fruit }) =>
      state.evolve({ isOpen: false, picked: fruit }),
    Submitted: (state) => state.evolve({ picked: "no result" }),
    Toggled: (state, { isOpen }) => state.evolve({ isOpen }),
    TypedQuery: (state, { query }) => state.evolve({ query }),
  },
  view: (html, { isGone, isOpen, picked, query }) =>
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
        onClosed: Message.Closed(),
        onEarlyEnter: html.props.isLate ? Message.EnteredEarly() : undefined,
        onPick: (fruit) => Message.PickedFruit({ fruit }),
        onSubmit: Message.Submitted(),
        onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
        onUpdate: (text) => Message.TypedQuery({ query: text }),
        value: query,
      }),
      html.p.children(`Picked ${picked}`),
      isGone && html.p.children("The list is gone")
    ),
});

const { role } = HtmlLocator;
const input = role("combobox", { name: "Go to a fruit" });

layer(TestHost.layer(), { buildPerTest: true })("SearchMenu", (it) => {
  it.effect("picks the first result with Enter, and keeps the text", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Fruits, { isLate: false });

      yield* play.type(input, "Pi");

      yield* play.expect(role("option", { name: "Apple" })).toBeAbsent();

      yield* play.keydown(input, "Enter");

      yield* play.expect(Locator.text("Picked Pineapple")).toExist();

      yield* play.expect(input).toHaveAttribute("aria-expanded", "false");

      yield* play.expect(input).toHaveValue("Pi");
    })
  );

  it.effect("waits with Enter for the results of the typed text", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Fruits, { isLate: true });

      yield* play.type(input, "Pi");

      yield* play.keydown(input, "Enter");

      yield* play.expect(Locator.text("Picked the next result")).toExist();

      yield* play.expect(input).toHaveAttribute("aria-expanded", "true");
    })
  );

  it.effect("leaves Enter to the caller while there is no result", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Fruits, { isLate: false });

      yield* play.type(input, "Plum");

      yield* play.submit(input);

      yield* play.expect(Locator.text("Picked no result")).toExist();
    })
  );

  it.effect("picks an earlier result with an arrow key and Enter", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Fruits, { isLate: true });

      yield* play.type(input, "Pi");

      yield* play.keydown(input, "ArrowDown");

      yield* play.keydown(input, "Enter");

      yield* play.expect(Locator.text("Picked Pineapple")).toExist();
    })
  );

  it.effect("says when the list is gone from the screen", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Fruits, { isLate: false });

      scene
        .childEmit(
          Combobox.Combobox,
          Combobox.ComboboxEvents.Settled({ open: true })
        )
        .expect(Locator.text("The list is gone"))
        .toBeAbsent()
        .childEmit(
          Combobox.Combobox,
          Combobox.ComboboxEvents.Settled({ open: false })
        )
        .expect(Locator.text("The list is gone"))
        .toExist();
    })
  );

  it.effect("says so when there is no result", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Fruits, { isLate: false });

      yield* play.type(input, "Plum");

      yield* play.expect(Locator.text("No fruit fits")).toExist();
    })
  );
});
