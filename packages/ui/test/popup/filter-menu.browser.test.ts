import { expect, it } from "@effect/vitest";
import { FilterMenu } from "@louver/ui/filter-menu";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as BrowserHost from "effect/ui/html/BrowserHost";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { page, userEvent } from "vite-plus/test/browser";

import { styledPlace } from "#test/setup/browser-page.ts";

const Message = UiSchema.TaggedEnum({
  FoundFruits: {},
  Ignored: {},
  PickedFruit: { value: Schema.String },
  Toggled: { isOpen: Schema.Boolean },
});

const Fruits = Html.component({
  message: Message,
  model: Schema.Struct({
    found: Schema.Array(Schema.String),
    isOpen: Schema.Boolean,
    picked: Schema.Array(Schema.String),
  }),
  name: "Fruits",
}).make({
  init: () => ({ found: [], isOpen: false, picked: ["Plum"] }),
  update: {
    FoundFruits: (state) => state.evolve({ found: () => ["Apple", "Plum"] }),
    Ignored: (state) => state.model,
    PickedFruit: (state, { value }) =>
      state.evolve({ picked: (picked) => [...picked, value] }),
    Toggled: (state, { isOpen }) => state.evolve({ isOpen }),
  },
  view: (html, { found, isOpen, picked }) =>
    html.div(
      FilterMenu(html, {
        isOpen,
        clear: { label: "Remove the filter", onPress: Message.Ignored() },
        items: Arr.map(found, (fruit) => ({
          isPicked: Arr.contains(picked, fruit),
          label: fruit,
          value: fruit,
        })),
        key: "fruit",
        label: "Fruit",
        onClosed: Message.Ignored(),
        onPick: (value) => Message.PickedFruit({ value }),
        onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
        picked: { count: `${picked.length}`, text: Arr.join(picked, ", ") },
        search: {
          label: "Search fruits",
          none: "Loading",
          onUpdate: () => Message.FoundFruits(),
          value: "",
        },
      })
    ),
});

const press = (keys: string) => Effect.promise(() => userEvent.keyboard(keys));

it.live("Tab before the first item is there leads to it in the end", () =>
  Effect.gen(function* () {
    const container = yield* styledPlace;

    yield* BrowserHost.mountEffect(Fruits, {}, container);

    yield* Effect.promise(() =>
      page.getByRole("button", { name: /^Fruit/u }).click()
    );

    const search = page.getByRole("searchbox", { name: "Search fruits" });

    yield* Effect.promise(() => expect.element(search).toHaveFocus());

    yield* press("{Tab}");

    const list = page.getByRole("group", { name: "Fruit" });

    yield* Effect.promise(() => expect.element(list).toHaveFocus());

    const field = search.element();

    if (field instanceof HTMLInputElement) {
      field.dispatchEvent(new InputEvent("input", { bubbles: true }));
    }

    const apple = page.getByRole("checkbox", { name: "Apple" });

    yield* Effect.promise(() => expect.element(apple).toBeVisible());

    yield* press(" {Tab} ");

    yield* Effect.promise(() => expect.element(apple).toBeChecked());

    yield* Effect.promise(() =>
      expect.element(page.getByRole("checkbox", { name: "Plum" })).toBeChecked()
    );
  })
);
