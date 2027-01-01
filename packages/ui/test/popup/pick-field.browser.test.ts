import { expect, it } from "@effect/vitest";
import { PickField } from "@louver/ui/pick-field";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as BrowserHost from "effect/ui/html/BrowserHost";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { page, userEvent } from "vite-plus/test/browser";

import { styledPlace } from "#test/setup/browser-page.ts";

const Message = UiSchema.TaggedEnum({
  Ignored: {},
  Toggled: { isOpen: Schema.Boolean },
  Typed: { query: Schema.String },
  WantedMore: {},
});

const part = 50;

const ItemSchema = Schema.Struct({
  label: Schema.String,
  note: Schema.optional(Schema.String),
  value: Schema.String,
});

const ItemsSchema = Schema.Array(ItemSchema);

const Choice = Html.component({
  message: Message,
  model: Schema.Struct({
    count: Schema.Finite,
    isOpen: Schema.Boolean,
    query: Schema.String,
  }),
  name: "Choice",
  props: Schema.Struct({
    create: Schema.optional(
      Schema.Struct({ href: Schema.String, label: Schema.String })
    ),
    isArriving: Schema.optional(Schema.Boolean),
    items: ItemsSchema,
    picked: Schema.optional(ItemSchema),
  }),
}).make({
  init: () => ({ count: part, isOpen: false, query: "" }),
  update: {
    Ignored: (state) => state.model,
    Toggled: (state, { isOpen }) => state.evolve({ isOpen }),
    Typed: (state, { query }) => state.evolve({ query }),
    WantedMore: (state) => state.evolve({ count: (count) => count + part }),
  },
  view: (html, { count, isOpen, query }) =>
    html.div(
      PickField(html, {
        isOpen,
        closeLabel: "Close",
        create: html.props.create,
        isArriving: html.props.isArriving,
        items: Arr.take(
          Arr.filter(html.props.items, ({ label }) =>
            Str.includes(query)(label)
          ),
          count
        ),
        key: "number",
        label: "Number",
        none: "No number fits",
        onClosed: Message.Ignored(),
        onMore: Message.WantedMore(),
        onPick: () => Message.Ignored(),
        onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
        picked: html.props.picked,
        placeholder: "Choose a number",
        search: {
          label: "Search numbers",
          onUpdate: (typed) => Message.Typed({ query: typed }),
          value: query,
        },
      }),
      html.button.children("Next")
    ),
});

const nextFrame = Effect.callback<number>((resume) => {
  requestAnimationFrame((time) => {
    resume(Effect.succeed(time));
  });
});

const someFrames = Effect.repeat(nextFrame, { times: 20 });

const openField = Effect.andThen(
  Effect.promise(() => page.getByRole("combobox", { name: "Number" }).click()),
  someFrames
);

const openChoiceIn = Effect.fnUntraced(function* (
  container: HTMLElement,
  items: typeof ItemsSchema.Type,
  create?: { readonly href: string; readonly label: string }
) {
  yield* BrowserHost.mountEffect(Choice, { create, items }, container);

  yield* openField;
});

const openChoice = (items: typeof ItemsSchema.Type) =>
  Effect.flatMap(styledPlace, (container) => openChoiceIn(container, items));

const numbers = Arr.makeBy(1000, (index) => ({
  label: `Number ${index + 1}`,
  value: `${index + 1}`,
}));

const openNumbers = openChoice(numbers);

const phone = Effect.acquireRelease(
  Effect.suspend(() => {
    const before = [window.innerWidth, window.innerHeight] as const;

    return Effect.as(
      Effect.promise(() => page.viewport(360, 740)),
      before
    );
  }),
  ([width, height]) => Effect.promise(() => page.viewport(width, height))
);

const options = page.getByRole("option");

it.live("asks for more items only when a person comes near the end", () =>
  Effect.gen(function* () {
    yield* openNumbers;

    expect(options.elements()).toHaveLength(part);

    options.elements().at(-1)?.scrollIntoView();

    yield* someFrames;

    expect(options.elements()).toHaveLength(2 * part);
  }).pipe(Effect.scoped)
);

it.live("shows the rest of a long list to a person with a keyboard", () =>
  Effect.gen(function* () {
    yield* openNumbers;

    yield* Effect.promise(() => userEvent.keyboard("{ArrowUp}"));

    yield* someFrames;

    expect(options.elements()).toHaveLength(2 * part);
  }).pipe(Effect.scoped)
);

it.live("leads from the search to the next control with Tab", () =>
  Effect.gen(function* () {
    yield* openNumbers;

    yield* Effect.promise(() => userEvent.tab());

    expect(document.activeElement?.textContent).toBe("Next");
  }).pipe(Effect.scoped)
);

const newNumber = { href: "#new", label: "New number" };

const openWithLink = Effect.flatMap(styledPlace, (container) =>
  openChoiceIn(container, numbers, newNumber)
);

const field = page.getByRole("combobox", { exact: true, name: "Number" });

it.live("leads from the search to the link below the list with Tab", () =>
  Effect.gen(function* () {
    yield* openWithLink;

    yield* Effect.promise(() => userEvent.tab());

    expect(document.activeElement?.textContent).toBe("New number");

    yield* Effect.promise(() => userEvent.keyboard("{Escape}"));

    yield* someFrames;

    expect(options.elements()).toHaveLength(0);

    expect(document.activeElement).toBe(field.element());
  }).pipe(Effect.scoped)
);

it.live("closes the list when a person follows the link below it", () =>
  Effect.gen(function* () {
    yield* openWithLink;

    yield* Effect.promise(() =>
      page.getByRole("link", { name: "New number" }).click()
    );

    yield* someFrames;

    expect(options.elements()).toHaveLength(0);

    expect(location.hash).toBe("#new");
  }).pipe(Effect.scoped)
);

it.live("does not send the form around it with Enter when nothing fits", () =>
  Effect.gen(function* () {
    const container = yield* styledPlace;
    const form = document.createElement("form");

    form.addEventListener("submit", (event) => {
      event.preventDefault();

      form.title = "sent";
    });

    container.append(form);

    yield* openChoiceIn(form, []);

    yield* Effect.promise(() => userEvent.keyboard("{Enter}"));

    expect(form.title).toBe("");
  }).pipe(Effect.scoped)
);

it.live("leaves a long name the width of the list on a phone", () =>
  Effect.gen(function* () {
    yield* phone;

    const label = "Everybody who pays for the big plan in Berlin and Hamburg";

    yield* openChoice([
      { label, note: Str.replaceAll(" ", "-")(label), value: "long" },
      { label: "Staff", note: "staff", value: "short" },
    ]);

    const rows = Arr.map(options.elements(), (option) => option.clientHeight);
    const name = page.getByText(label, { exact: true }).element();

    expect(name.getBoundingClientRect().width).toBeGreaterThan(220);

    expect(rows[1]).toBeLessThan(40);
  }).pipe(Effect.scoped)
);

it.live("does not make a form wider than a phone for a long choice", () =>
  Effect.gen(function* () {
    yield* phone;

    const container = yield* styledPlace;

    container.className = "grid";

    const picked = {
      label: "Alexandra Konstantinopoulos",
      note: "alexandra.konstantinopoulos@kiosk.example",
      value: "long",
    };

    yield* BrowserHost.mountEffect(
      Choice,
      { items: [picked], picked },
      container
    );

    expect(field.element().getBoundingClientRect().right).toBeLessThanOrEqual(
      window.innerWidth
    );
  }).pipe(Effect.scoped)
);

it.live("keeps the search in its place while a person types", () =>
  Effect.gen(function* () {
    const container = yield* styledPlace;
    const search = page.getByRole("combobox", { name: "Search numbers" });
    const top = () => search.element().getBoundingClientRect().top;

    container.style.cssText = "position: fixed; bottom: 40px";

    yield* openChoiceIn(container, numbers);

    const before = top();

    yield* Effect.promise(() => userEvent.keyboard("1000"));

    yield* someFrames;

    expect(options.elements()).toHaveLength(1);

    expect(top()).toBe(before);

    yield* Effect.promise(() => userEvent.keyboard("0"));

    yield* someFrames;

    expect(top()).toBe(before);
  }).pipe(Effect.scoped)
);

it.live("hides the list until the first items arrive", () =>
  Effect.gen(function* () {
    const container = yield* styledPlace;
    const list = page.getByRole("dialog", { name: "Number" });

    const looks = () =>
      Arr.map(list.elements(), (popup) => getComputedStyle(popup).opacity);

    const { setProps } = yield* BrowserHost.mountEffect(
      Choice,
      { isArriving: true, items: [] },
      container
    );

    yield* openField;

    const before = looks();

    setProps({ isArriving: false, items: numbers });

    yield* someFrames;

    expect([before, looks()]).toStrictEqual([["0"], ["1"]]);
  }).pipe(Effect.scoped)
);
