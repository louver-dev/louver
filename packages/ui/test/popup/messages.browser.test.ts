import { expect, it } from "@effect/vitest";
import { Messages } from "@louver/ui/messages";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as BrowserHost from "effect/ui/html/BrowserHost";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { page, userEvent } from "vite-plus/test/browser";

import { styledPlace } from "#test/setup/browser-page.ts";

const Message = UiSchema.TaggedEnum({
  ClosedMessage: { id: Schema.String },
  PressedSave: {},
});

const Page = Html.component({
  message: Message,
  model: Schema.Struct({ open: Schema.Array(Schema.String) }),
  name: "Page",
  props: Schema.Struct({ ids: Schema.Array(Schema.String) }),
}).make({
  init: () => ({ open: [] }),
  update: {
    ClosedMessage: (state, { id }) =>
      state.evolve({ open: Arr.filter((one) => one !== id) }),
    PressedSave: (state) => state.evolve({ open: state.props.ids }),
  },
  view: (html, { open }) =>
    html.div(
      html.button.on("click", Message.PressedSave()).children("Save"),
      html.p
        .attr(
          "style",
          "anchor-name: --connection-notice; position: fixed; bottom: 8rem"
        )
        .children("Not connected"),
      Messages(html, {
        close: "Close",
        label: "Messages",
        messages: Arr.map(html.props.ids, (id) => ({
          id,
          isOpen: Arr.contains(open, id),
          text: id,
        })),
        onClose: (id) => Message.ClosedMessage({ id }),
      })
    ),
});

const save = page.getByRole("button", { name: "Save" });

const closes = page.getByRole("button", { name: "Close" });

const openMessages = Effect.fnUntraced(function* (ids: readonly string[]) {
  const container = yield* styledPlace;

  yield* BrowserHost.mountEffect(Page, { ids }, container);

  yield* Effect.promise(() => save.click());
});

const press = (keys: string) => Effect.promise(() => userEvent.keyboard(keys));

it.live("gives the focus back after the keyboard closed the last message", () =>
  Effect.gen(function* () {
    yield* openMessages(["Not saved"]);

    yield* press("{F6}{Tab}{Tab}");

    expect(document.activeElement?.ariaLabel).toBe("Close");

    yield* press("{Enter}");

    yield* Effect.promise(() => expect.element(closes).not.toBeInTheDocument());

    expect(document.activeElement).toBe(save.element());
  }).pipe(Effect.scoped)
);

it.live("keeps every message in reach when there are too many", () =>
  Effect.gen(function* () {
    yield* openMessages(Arr.makeBy(20, (index) => `Message ${index}`));

    yield* Effect.promise(() => closes.first().click());

    yield* Effect.promise(() => closes.last().click());

    yield* Effect.promise(() => expect.element(closes).toHaveLength(18));
  }).pipe(Effect.scoped)
);
