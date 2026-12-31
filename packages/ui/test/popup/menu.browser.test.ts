import { expect, it } from "@effect/vitest";
import { Menu } from "@louver/ui/menu";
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
});

const Actions = Html.component({
  message: Message,
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  name: "Actions",
}).make({
  init: () => ({ isOpen: false }),
  update: {
    Ignored: (state) => state.model,
    Toggled: (state, { isOpen }) => state.evolve({ isOpen }),
  },
  view: (html, { isOpen }) =>
    Menu(html, {
      isOpen,
      items: [
        { label: "Rename", value: "rename" },
        { label: "Copy", value: "copy" },
        { label: "Remove", value: "remove" },
      ],
      onPick: () => Message.Ignored(),
      onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
      trigger: html.button.children("Actions"),
    }),
});

const trigger = page.getByRole("button", { name: "Actions" });
const entries = page.getByRole("menuitem", { includeHidden: true });

const mountActions = Effect.gen(function* () {
  const container = yield* styledPlace;

  yield* BrowserHost.mountEffect(Actions, {}, container);
});

const press = (keys: string) => Effect.promise(() => userEvent.keyboard(keys));

const focused = () => document.activeElement?.textContent;

it.live("keeps its entries in the page until it has faded out", () =>
  Effect.gen(function* () {
    yield* mountActions;

    yield* Effect.promise(() => trigger.click());

    const popup = page.getByRole("menu").element();

    yield* Effect.promise(() =>
      expect.poll(() => getComputedStyle(popup).opacity).toBe("1")
    );

    popup.addEventListener("transitionrun", () => {
      for (const fade of popup.getAnimations()) {
        fade.pause();
      }
    });

    yield* Effect.promise(() => trigger.click());

    yield* Effect.promise(() =>
      expect.poll(() => popup.getAnimations()).not.toHaveLength(0)
    );

    expect(entries.elements()).toHaveLength(3);

    for (const fade of popup.getAnimations()) {
      fade.finish();
    }

    yield* Effect.promise(() =>
      expect.poll(() => entries.elements()).toHaveLength(0)
    );
  }).pipe(Effect.scoped)
);

it.live("opens with the arrow keys, also for the second time", () =>
  Effect.gen(function* () {
    yield* mountActions;

    yield* Effect.sync(() => {
      trigger.element().focus();
    });

    yield* press("{ArrowUp}");

    yield* Effect.promise(() => expect.poll(focused).toBe("Remove"));

    yield* press("{Escape}");

    yield* Effect.promise(() => expect.poll(focused).toBe("Actions"));

    yield* Effect.promise(() =>
      expect.poll(() => entries.elements()).toHaveLength(0)
    );

    yield* press("{ArrowUp}");

    yield* Effect.promise(() => expect.poll(focused).toBe("Remove"));

    yield* press("{Escape}{ArrowDown}");

    yield* Effect.promise(() => expect.poll(focused).toBe("Rename"));
  }).pipe(Effect.scoped)
);
