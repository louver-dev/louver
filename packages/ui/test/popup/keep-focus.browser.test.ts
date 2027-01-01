import { expect, it } from "@effect/vitest";
import { KeepFocus } from "@louver/ui/keep-focus";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as BrowserHost from "effect/ui/html/BrowserHost";
import * as Html from "effect/ui/html/Html";
import { page, userEvent } from "vite-plus/test/browser";

import { styledPlace } from "#test/setup/browser-page.ts";

const Place = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "Place",
  props: Schema.Struct({ isLong: Schema.Boolean }),
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) =>
    html.div(
      html.div
        .onMount(KeepFocus())
        .children(
          html.props.isLong
            ? html.div.key("long").children(html.button.children("Long list"))
            : html.button.key("short").children("Short menu")
        ),
      html.button.children("Other"),
      html.p.children("Text")
    ),
});

const nextFrame = Effect.callback<number>((resume) => {
  requestAnimationFrame((time) => {
    resume(Effect.succeed(time));
  });
});

const openPlace = Effect.gen(function* () {
  const container = yield* styledPlace;

  const { setProps } = yield* BrowserHost.mountEffect(
    Place,
    { isLong: false },
    container
  );

  return {
    change: Effect.andThen(
      Effect.sync(() => {
        setProps({ isLong: true });
      }),
      Effect.repeat(nextFrame, { times: 3 })
    ),
  };
});

const press = (name: string) =>
  Effect.promise(() => page.getByRole("button", { name }).click());

it.live("gives the focus to the button that takes the place of another", () =>
  Effect.gen(function* () {
    const { change } = yield* openPlace;

    yield* press("Short menu");

    yield* change;

    expect(document.activeElement?.textContent).toBe("Long list");
  }).pipe(Effect.scoped)
);

it.live("does not take the focus from another place", () =>
  Effect.gen(function* () {
    const { change } = yield* openPlace;

    yield* press("Short menu");

    yield* press("Other");

    yield* change;

    expect(document.activeElement?.textContent).toBe("Other");
  }).pipe(Effect.scoped)
);

it.live("does not take the focus after a press on the page", () =>
  Effect.gen(function* () {
    const { change } = yield* openPlace;

    yield* press("Short menu");

    yield* Effect.promise(() => page.getByText("Text").click());

    yield* change;

    expect(document.activeElement).toBe(document.body);
  }).pipe(Effect.scoped)
);

it.live("does not take the focus when nobody was there", () =>
  Effect.gen(function* () {
    const { change } = yield* openPlace;

    yield* change;

    expect(document.activeElement).toBe(document.body);

    yield* Effect.promise(() => userEvent.tab());

    expect(document.activeElement?.textContent).toBe("Long list");
  }).pipe(Effect.scoped)
);
