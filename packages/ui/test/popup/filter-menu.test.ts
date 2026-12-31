import { layer } from "@effect/vitest";
import { FilterMenu } from "@louver/ui/filter-menu";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as HtmlScene from "effect/ui/html/testing/HtmlScene";
import * as Popover from "effect/ui/kit/Popover";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({
  ClearedFilter: {},
  Closed: {},
  PickedFruit: { value: Schema.String },
  Toggled: { isOpen: Schema.Boolean },
  TypedQuery: { query: Schema.String },
});

const fruits = ["Apple", "Pear"];

const Fruits = Html.component({
  message: Message,
  model: Schema.Struct({
    isGone: Schema.Boolean,
    isOpen: Schema.Boolean,
    picked: Schema.Array(Schema.String),
    query: Schema.String,
  }),
  name: "Fruits",
}).make({
  init: () => ({ isGone: false, isOpen: false, picked: [], query: "" }),
  update: {
    ClearedFilter: (state) => state.evolve({ picked: [] }),
    Closed: (state) => state.evolve({ isGone: true }),
    PickedFruit: (state, { value }) =>
      state.evolve({ picked: (picked) => [...picked, value] }),
    Toggled: (state, { isOpen }) => state.evolve({ isOpen }),
    TypedQuery: (state, { query }) => state.evolve({ query }),
  },
  view: (html, { isGone, isOpen, picked, query }) =>
    html.div(
      FilterMenu(html, {
        isOpen,
        clear: { label: "Remove the filter", onPress: Message.ClearedFilter() },
        items: Arr.map(Arr.filter(fruits, Str.includes(query)), (fruit) => ({
          count: "3",
          isPicked: Arr.contains(picked, fruit),
          label: fruit,
          value: fruit,
        })),
        key: "fruit",
        label: "Fruit",
        note: "2 more",
        onClosed: Message.Closed(),
        onPick: (value) => Message.PickedFruit({ value }),
        onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
        picked: Arr.isReadonlyArrayNonEmpty(picked)
          ? { count: `${picked.length}`, text: Arr.join(picked, ", ") }
          : undefined,
        search: {
          label: "Search fruits",
          none: "Nothing found",
          onUpdate: (text) => Message.TypedQuery({ query: text }),
          value: query,
        },
      }),
      isGone && html.p.children("The options are gone")
    ),
});

const { role } = HtmlLocator;
const pear = role("checkbox", { name: "Pear 3" });
const status = role("status");
const search = role("searchbox", { name: "Search fruits" });

layer(TestHost.layer(), { buildPerTest: true })("FilterMenu", (it) => {
  it.effect(
    "keeps the focus on a picked option, says it on its button, and empties the filter",
    () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Fruits, {});

        yield* play.click(role("button", { name: "Fruit" }));

        yield* play.focus(pear);

        yield* play.click(pear);

        yield* play.expect(pear).toBeChecked();

        yield* play.expect(pear).toBeFocused();

        yield* play.expect(role("button", { name: "Fruit, Pear" })).toExist();

        yield* play.click(role("button", { name: "Remove the filter" }));

        yield* play.expect(role("button", { name: "Fruit" })).toExist();

        yield* play.expect(pear).toBeChecked(false);
      })
  );

  it.effect(
    "tells screen readers how many options are missing, and when none fits",
    () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Fruits, {});

        yield* play.click(role("button", { name: "Fruit" }));

        yield* play.expect(status).toHaveText("2 more");

        yield* play.type(search, "Pe");

        yield* play.expect(role("checkbox", { name: "Apple 3" })).toBeAbsent();

        yield* play.expect(pear).toExist();

        yield* play.type(search, "Plum");

        yield* play.expect(status).toHaveText("Nothing found");
      })
  );

  it.effect("says when its options are gone from the screen", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Fruits, {});

      scene
        .childEmit(
          Popover.Popover,
          "fruit",
          Popover.PopoverEvents.Settled({ open: true })
        )
        .expect(Locator.text("The options are gone"))
        .toBeAbsent()
        .childEmit(
          Popover.Popover,
          "fruit",
          Popover.PopoverEvents.Settled({ open: false })
        )
        .expect(Locator.text("The options are gone"))
        .toExist();
    })
  );
});
