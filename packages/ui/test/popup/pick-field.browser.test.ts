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
  WantedMore: {},
});

const part = 50;

const ItemsSchema = Schema.Array(
  Schema.Struct({
    label: Schema.String,
    note: Schema.optional(Schema.String),
    value: Schema.String,
  })
);

const Choice = Html.component({
  message: Message,
  model: Schema.Struct({ count: Schema.Finite, isOpen: Schema.Boolean }),
  name: "Choice",
  props: Schema.Struct({ items: ItemsSchema }),
}).make({
  init: () => ({ count: part, isOpen: false }),
  update: {
    Ignored: (state) => state.model,
    Toggled: (state, { isOpen }) => state.evolve({ isOpen }),
    WantedMore: (state) => state.evolve({ count: (count) => count + part }),
  },
  view: (html, { count, isOpen }) =>
    html.div(
      PickField(html, {
        isOpen,
        closeLabel: "Close",
        items: Arr.take(html.props.items, count),
        key: "number",
        label: "Number",
        none: "No number fits",
        onClosed: Message.Ignored(),
        onMore: Message.WantedMore(),
        onPick: () => Message.Ignored(),
        onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
        placeholder: "Choose a number",
        search: {
          label: "Search numbers",
          onUpdate: () => Message.Ignored(),
          value: "",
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

const openChoiceIn = Effect.fnUntraced(function* (
  container: HTMLElement,
  items: typeof ItemsSchema.Type
) {
  yield* BrowserHost.mountEffect(Choice, { items }, container);

  yield* Effect.promise(() =>
    page.getByRole("combobox", { name: "Number" }).click()
  );

  yield* someFrames;
});

const openChoice = (items: typeof ItemsSchema.Type) =>
  Effect.flatMap(styledPlace, (container) => openChoiceIn(container, items));

const openNumbers = openChoice(
  Arr.makeBy(1000, (index) => ({
    label: `Number ${index + 1}`,
    value: `${index + 1}`,
  }))
);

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
