import { layer } from "@effect/vitest";
import { SuggestField } from "@louver/ui/suggest-field";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({
  Loaded: { cities: Schema.Array(Schema.String) },
  Picked: { value: Schema.String },
  Toggled: { isOpen: Schema.Boolean },
  Typed: { isOpen: Schema.Boolean, text: Schema.String },
});

const City = Html.component({
  message: Message,
  model: Schema.Struct({
    cities: Schema.Array(Schema.String),
    isOpen: Schema.Boolean,
    text: Schema.String,
  }),
  name: "City",
}).make({
  init: () => ({ cities: ["Berlin", "Bern", "Rome"], isOpen: false, text: "" }),
  update: {
    Loaded: (state, { cities }) => state.evolve({ cities }),
    Picked: (state, { value }) => state.evolve({ text: value }),
    Toggled: (state, { isOpen }) => state.evolve({ isOpen }),
    Typed: (state, typed) => state.evolve(typed),
  },
  view: (html, { cities, isOpen, text }) => {
    const load = (name: string, loaded: readonly string[]) =>
      html.button
        .key(name)
        .on("mousedown", Message.Loaded({ cities: loaded }), {
          preventDefault: true,
        })
        .children(name);

    return html.div.children(
      SuggestField(html, {
        isOpen,
        closeLabel: "Close",
        items: Arr.map(cities, (city) => ({
          label: city,
          note: "EU",
          searched: `eu.${city}`,
          value: city,
        })),
        key: "city",
        label: "City",
        listLabel: "Cities",
        onPick: (value) => Message.Picked({ value }),
        onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
        onUpdate: (written, isNextOpen) =>
          Message.Typed({ isOpen: isNextOpen, text: written }),
        value: text,
      }),
      load("Load Bernau", [...cities, "Bernau"]),
      load("Load nothing", [])
    );
  },
});

const { label, role } = HtmlLocator;
const field = label("City");
const options = role("option");
const button = (name: string) => role("button", { name });

layer(TestHost.layer(), { buildPerTest: true })("SuggestField", (it) => {
  it.effect("picks a suggestion, only with the keyboard", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(City, {});

      yield* play.type(field, "ber");

      yield* play.expect(options).toHaveCount(2);

      yield* play.keydown(field, "ArrowDown");

      yield* play.keydown(field, "ArrowDown");

      yield* play.keydown(field, "Enter");

      yield* play.expect(field).toHaveValue("Bern");

      yield* play.expect(options).toHaveCount(0);
    })
  );

  it.effect("keeps a text that is no suggestion", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(City, {});

      yield* play.type(field, "Ber");

      yield* play.keydown(field, "Escape");

      yield* play.expect(options).toHaveCount(0);

      yield* play.expect(field).toHaveValue("Ber");
    })
  );

  it.effect("shows all suggestions again for a finished one", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(City, {});

      yield* play.type(field, "eu.Rome");

      yield* play.keydown(field, "Escape");

      yield* play.keydown(field, "ArrowDown");

      yield* play.expect(options).toHaveCount(3);
    })
  );

  it.effect("stays closed when something arrives for the typed text", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(City, {});

      yield* play.focus(field);

      yield* play.type(field, "Ber");

      yield* play.keydown(field, "Escape");

      yield* play.type(field, "Berna");

      yield* play.click(button("Load Bernau"));

      yield* play.expect(field).toBeFocused();

      yield* play.expect(options).toHaveCount(0);

      yield* play.keydown(field, "ArrowDown");

      yield* play.expect(options).toHaveCount(1);
    })
  );

  it.effect("does not open without a suggestion", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(City, {});

      yield* play.type(field, "Berna");

      yield* play.keydown(field, "ArrowDown");

      yield* play.click(button("Load Bernau"));

      yield* play.expect(options).toHaveCount(0);
    })
  );

  it.effect("closes when the last suggestion goes away", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(City, {});

      yield* play.type(field, "Ber");

      yield* play.expect(field).toHaveAttribute("aria-expanded", "true");

      yield* play.click(button("Load nothing"));

      yield* play.expect(field).toHaveAttribute("aria-expanded", "false");
    })
  );
});
