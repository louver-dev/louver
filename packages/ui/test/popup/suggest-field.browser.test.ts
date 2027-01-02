import { expect, it } from "@effect/vitest";
import { SuggestField } from "@louver/ui/suggest-field";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as BrowserHost from "effect/ui/html/BrowserHost";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { page, userEvent } from "vite-plus/test/browser";

import { styledPlace } from "#test/setup/browser-page.ts";

const Message = UiSchema.TaggedEnum({
  Ignored: {},
  Toggled: { isOpen: Schema.Boolean },
  ToggledRome: {},
  Typed: { isOpen: Schema.Boolean, text: Schema.String },
});

const City = Html.component({
  message: Message,
  model: Schema.Struct({
    hasRome: Schema.Boolean,
    isOpen: Schema.Boolean,
    text: Schema.String,
  }),
  name: "City",
}).make({
  init: () => ({ hasRome: true, isOpen: false, text: "" }),
  update: {
    Ignored: (state) => state.model,
    Toggled: (state, { isOpen }) => state.evolve({ isOpen }),
    ToggledRome: (state) => state.evolve({ hasRome: (hasRome) => !hasRome }),
    Typed: (state, typed) => state.evolve(typed),
  },
  view: (html, { hasRome, isOpen, text }) =>
    html.div(
      SuggestField(html, {
        isOpen,
        closeLabel: "Close",
        items: hasRome ? [{ label: "Rome", value: "rome" }] : [],
        key: "city",
        label: "City",
        listLabel: "Cities",
        onPick: () => Message.Ignored(),
        onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
        onUpdate: (written, isNextOpen) =>
          Message.Typed({ isOpen: isNextOpen, text: written }),
        value: text,
      }),
      html.button
        .on("contextmenu", Message.ToggledRome())
        .children(hasRome ? "Rome is there" : "Rome is gone")
    ),
});

const next = page.getByText(/^Rome is/u);

const toggleRomeWithoutPress = Effect.sync(() =>
  next.element().dispatchEvent(new Event("contextmenu"))
);

it.live("a list that ran out of suggestions does not come back alone", () =>
  Effect.gen(function* () {
    const container = yield* styledPlace;

    yield* BrowserHost.mountEffect(City, {}, container);

    const field = page.getByRole("combobox", { name: "City" });

    yield* Effect.promise(() => userEvent.type(field, "Ro"));

    const list = page.getByRole("listbox", {
      includeHidden: true,
      name: "Cities",
    });

    yield* Effect.promise(() => expect.element(list).toBeVisible());

    yield* toggleRomeWithoutPress;

    yield* Effect.promise(() => expect.element(list).not.toBeInTheDocument());

    yield* Effect.promise(() => userEvent.keyboard("{Tab}"));

    yield* Effect.promise(() => expect.element(next).toHaveFocus());

    yield* toggleRomeWithoutPress;

    yield* Effect.promise(() =>
      expect.element(next).toHaveTextContent("Rome is there")
    );

    yield* Effect.promise(() =>
      expect.element(field).toHaveAttribute("aria-expanded", "false")
    );
  })
);
