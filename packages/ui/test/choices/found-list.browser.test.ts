import { expect, it } from "@effect/vitest";
import { FoundList } from "@louver/ui/found-list";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as BrowserHost from "effect/ui/html/BrowserHost";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { page } from "vite-plus/test/browser";

import { styledPlace } from "#test/setup/browser-page.ts";

const Message = UiSchema.TaggedEnum({
  Picked: { value: Schema.String },
  Searched: {},
});

const Fruits = Html.component({
  message: Message,
  model: Schema.Struct({
    picked: Schema.Array(Schema.String),
    search: Schema.String,
  }),
  name: "Fruits",
}).make({
  init: () => ({ picked: [], search: "" }),
  update: {
    Picked: (state, { value }) =>
      state.evolve({ picked: (picked) => [...picked, value] }),
    Searched: (state) => state.evolve({ search: "fruit" }),
  },
  view: (html, { picked, search }) =>
    html.div(
      html.button.on("click", Message.Searched()).children("Search"),
      FoundList(html, {
        search,
        items: Arr.makeBy(50, (at) => ({
          isPicked: Arr.contains(picked, `${at}`),
          label: `Fruit ${at}`,
          value: `${at}`,
        })),
        label: "Fruit",
        none: "None",
        onPick: (value) => Message.Picked({ value }),
      })
    ),
});

it.live("a search starts at the top of the list, and a pick stays there", () =>
  Effect.gen(function* () {
    const container = yield* styledPlace;

    yield* BrowserHost.mountEffect(Fruits, {}, container);

    const first = page.getByRole("checkbox", { exact: true, name: "Fruit 0" });
    const last = page.getByRole("checkbox", { name: "Fruit 49" });

    yield* Effect.promise(() => last.click());

    yield* Effect.promise(() => expect.element(last).toBeChecked());

    yield* Effect.promise(() => expect.element(last).toBeInViewport());

    yield* Effect.promise(() => expect.element(first).not.toBeInViewport());

    yield* Effect.promise(() =>
      page.getByRole("button", { name: "Search" }).click()
    );

    yield* Effect.promise(() => expect.element(first).toBeInViewport());
  })
);
