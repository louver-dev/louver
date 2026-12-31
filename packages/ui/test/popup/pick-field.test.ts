import { layer } from "@effect/vitest";
import { PickField } from "@louver/ui/pick-field";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Html from "effect/ui/html/Html";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({
  Closed: {},
  EnteredEarly: {},
  NearedEnd: {},
  PickedFruit: { fruit: Schema.String },
  Toggled: { isOpen: Schema.Boolean },
  TypedQuery: { query: Schema.String },
});

const fruits = ["Apple", "Pear", "Pineapple"];

const Fruits = Html.component({
  message: Message,
  model: Schema.Struct({
    fruit: Schema.String,
    isOpen: Schema.Boolean,
    note: Schema.String,
    query: Schema.String,
  }),
  name: "Fruits",
  props: Schema.Struct({ isLate: Schema.Boolean, start: Schema.String }),
}).make({
  init: ({ props }) => ({
    fruit: props.start,
    isOpen: false,
    note: "",
    query: "",
  }),
  update: {
    Closed: (state) => state.evolve({ note: "The list is gone", query: "" }),
    EnteredEarly: (state) => state.evolve({ note: "Waits for the result" }),
    NearedEnd: (state) => state.evolve({ note: "Needs more" }),
    PickedFruit: (state, { fruit }) => state.evolve({ fruit, isOpen: false }),
    Toggled: (state, { isOpen }) => state.evolve({ isOpen }),
    TypedQuery: (state, { query }) => state.evolve({ query }),
  },
  view: (html, { fruit, isOpen, note, query }) =>
    html.div(
      PickField(html, {
        isOpen,
        closeLabel: "Close",
        items: Arr.map(Arr.filter(fruits, Str.includes(query)), (value) => ({
          label: value,
          note: "ripe",
          value,
        })),
        key: "fruit",
        label: "Fruit",
        none: "No fruit fits",
        onClosed: Message.Closed(),
        onEarlyEnter: html.props.isLate ? Message.EnteredEarly() : undefined,
        onMore: Message.NearedEnd(),
        onPick: (value) => Message.PickedFruit({ fruit: value }),
        onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
        picked:
          fruit === "" ? undefined : { label: `A ${fruit}`, value: fruit },
        placeholder: "Choose a fruit",
        search: {
          label: "Search fruits",
          onUpdate: (text) => Message.TypedQuery({ query: text }),
          value: query,
        },
        status: `${fruits.length} fruits`,
      }),
      html.p.children(note)
    ),
});

const { role } = HtmlLocator;
const field = role("combobox", { name: "Fruit" });
const search = role("combobox", { name: "Search fruits" });

const openFruits = Effect.fnUntraced(function* (
  props: { readonly isLate?: boolean; readonly start?: string } = {}
) {
  const play = yield* HtmlPlay.make(Fruits, {
    isLate: false,
    start: "",
    ...props,
  });

  yield* play.keydown(field, "ArrowDown");

  return play;
});

layer(TestHost.layer(), { buildPerTest: true })("PickField", (it) => {
  it.effect("says what is picked, also when the list does not have it", () =>
    Effect.gen(function* () {
      const empty = yield* HtmlPlay.make(Fruits, { isLate: false, start: "" });

      yield* empty.expect(field).toHaveText("Choose a fruit");

      const full = yield* HtmlPlay.make(Fruits, {
        isLate: false,
        start: "Plum",
      });

      yield* full.expect(field).toHaveText("A Plum");
    })
  );

  it.effect("finds an item and picks it, only with the keyboard", () =>
    Effect.gen(function* () {
      const play = yield* openFruits();

      yield* play.type(search, "Pi");

      yield* play.expect(role("option")).toHaveCount(1);

      yield* play.keydown(search, "Enter");

      yield* play.expect(field).toHaveText("A Pineapple");

      yield* play.expect(field).toHaveAttribute("aria-expanded", "false");
    })
  );

  it.effect("changes nothing with Escape", () =>
    Effect.gen(function* () {
      const play = yield* openFruits({ start: "Pear" });

      yield* play.type(search, "Pi");

      yield* play.keydown(search, "Escape");

      yield* play.expect(field).toHaveAttribute("aria-expanded", "false");

      yield* play.expect(field).toHaveText("A Pear");
    })
  );

  it.effect("waits with Enter for the items of the typed text", () =>
    Effect.gen(function* () {
      const play = yield* openFruits({ isLate: true });

      yield* play.type(search, "Pi");

      yield* play.keydown(search, "Enter");

      yield* play.expect(Locator.text("Waits for the result")).toExist();

      yield* play.expect(field).toHaveText("Choose a fruit");
    })
  );

  it.effect("waits with Enter also while there is no item yet", () =>
    Effect.gen(function* () {
      const play = yield* openFruits({ isLate: true });

      yield* play.type(search, "Plum");

      yield* play.expect(Locator.text("No fruit fits")).toExist();

      yield* play.keydown(search, "Enter");

      yield* play.expect(Locator.text("Waits for the result")).toExist();

      yield* play.expect(field).toHaveAttribute("aria-expanded", "true");
    })
  );

  it.effect("stays open with Enter when no item fits", () =>
    Effect.gen(function* () {
      const play = yield* openFruits();

      yield* play.type(search, "Plum");

      yield* play.keydown(search, "Enter");

      yield* play.expectIgnored();

      yield* play.expect(field).toHaveAttribute("aria-expanded", "true");
    })
  );

  it.effect("asks for more near the end of the items", () =>
    Effect.gen(function* () {
      const play = yield* openFruits();

      yield* play.mounted(HtmlMount.OnScreen, true);

      yield* play.expect(Locator.text("Needs more")).toExist();
    })
  );

  it.effect("says so when no item fits", () =>
    Effect.gen(function* () {
      const play = yield* openFruits();

      yield* play.type(search, "Plum");

      yield* play.expect(Locator.text("No fruit fits")).toExist();
    })
  );
});
