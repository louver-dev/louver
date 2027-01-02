import { expect, it } from "@effect/vitest";
import { Button } from "@louver/ui/button";
import { Dialog } from "@louver/ui/dialog";
import { Drawer } from "@louver/ui/drawer";
import { KeepFocus } from "@louver/ui/keep-focus";
import { Menu } from "@louver/ui/menu";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as BrowserHost from "effect/ui/html/BrowserHost";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { page, userEvent } from "vite-plus/test/browser";

import { plainPlace, styledPlace } from "#test/setup/browser-page.ts";

const PopupSchema = Schema.Literals(["dialog", "menu", "none"]);

const Message = UiSchema.TaggedEnum({
  Closed: { popup: PopupSchema },
  Ignored: {},
  Showed: { popup: PopupSchema },
});

const List = Html.component({
  message: Message,
  model: Schema.Struct({ popup: PopupSchema }),
  name: "List",
  props: Schema.Struct({
    hasNotice: Schema.Boolean,
    hasOther: Schema.Boolean,
    hasRow: Schema.Boolean,
    isInDrawer: Schema.Boolean,
    news: Schema.String,
  }),
}).make({
  init: () => ({ popup: "none" }),
  update: {
    Closed: (state, closed) =>
      state.evolve({
        popup: (popup) => (popup === closed.popup ? "none" : popup),
      }),
    Ignored: (state) => state.model,
    Showed: (state, { popup }) => state.evolve({ popup }),
  },
  view: (html, { popup }) => {
    const { hasNotice, hasOther, hasRow, isInDrawer, news } = html.props;

    const toggled = (name: "dialog" | "menu") => (isOpen: boolean) =>
      isOpen
        ? Message.Showed({ popup: name })
        : Message.Closed({ popup: name });

    const Place = html.div.onMount(KeepFocus({ next: "h2" })).children(
      html.h2.attr("tabindex", "-1").children("Title"),
      html.p.children("Text"),
      news !== "" && html.p.children(news),
      html.div.children(
        hasRow && [
          Button(html, {
            onPress: Message.Showed({ popup: "dialog" }),
          }).children("Delete"),
          Menu(html, {
            isOpen: popup === "menu",
            items: [{ label: "Rename", value: "rename" }],
            onPick: () => Message.Showed({ popup: "dialog" }),
            onToggle: toggled("menu"),
            trigger: html.button.children("Actions"),
          }),
        ]
      )
    );

    return html.div.children(
      isInDrawer
        ? Drawer(html, {
            children: () => [Place],
            isOpen: true,
            label: "Navigation",
            onToggle: () => Message.Ignored(),
            trigger: (button) => button.children("Open"),
          })
        : Place,
      hasOther && Button(html, {}).children("Other"),
      hasNotice &&
        html.div
          .attr("role", "dialog")
          .children(Button(html, {}).children("Close")),
      Dialog(html, {
        children: () => [Button(html, {}).children("Inside")],
        isOpen: popup === "dialog",
        onToggle: toggled("dialog"),
        title: "Question",
      })
    );
  },
});

const nextFrame = Effect.callback<number>((resume) => {
  requestAnimationFrame((time) => {
    resume(Effect.succeed(time));
  });
});

const before = {
  hasNotice: false,
  hasOther: true,
  hasRow: true,
  isInDrawer: false,
  news: "",
};

const withoutRow = { ...before, hasRow: false };

const listIn = Effect.fnUntraced(function* (container: HTMLElement) {
  const { setProps } = yield* BrowserHost.mountEffect(List, before, container);

  return (next: typeof before) =>
    Effect.andThen(
      Effect.sync(() => {
        setProps(next);
      }),
      Effect.repeat(nextFrame, { times: 3 })
    );
});

const openList = Effect.flatMap(styledPlace, listIn);

const Rows = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "Rows",
  props: Schema.Struct({ hasButton: Schema.Boolean, hasRow: Schema.Boolean }),
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) =>
    html.div
      .onMount(KeepFocus({ next: "h2", row: "li" }))
      .children(
        html.h2.attr("tabindex", "-1").children("Title"),
        html.ul.children(
          html.props.hasRow &&
            html.li
              .attr("tabindex", "-1")
              .children(
                "Row",
                html.props.hasButton && html.button.children("Delete")
              )
        )
      ),
});

const press = (name: string) =>
  Effect.promise(() => page.getByRole("button", { name }).click());

const focused = () => document.activeElement?.textContent;

it.live("moves the focus from a button that goes away", () =>
  Effect.gen(function* () {
    const change = yield* openList;

    yield* press("Delete");

    yield* Effect.promise(() => expect.poll(focused).toBe("Inside"));

    yield* Effect.promise(() => userEvent.keyboard("{Escape}"));

    yield* Effect.promise(() => expect.poll(focused).toBe("Delete"));

    yield* change(withoutRow);

    expect(focused()).toBe("Title");
  }).pipe(Effect.scoped)
);

it.live("moves the focus from a menu that goes away with its button", () =>
  Effect.gen(function* () {
    const change = yield* openList;

    yield* press("Actions");

    yield* Effect.promise(() => expect.poll(focused).toBe("Rename"));

    yield* change(withoutRow);

    expect(focused()).toBe("Title");
  }).pipe(Effect.scoped)
);

it.live("leaves the focus to a dialog that a menu opens, each time", () =>
  Effect.gen(function* () {
    yield* Effect.flatMap(plainPlace, listIn);

    const askAndClose = Effect.gen(function* () {
      yield* press("Actions");

      yield* Effect.promise(() =>
        page.getByRole("menuitem", { name: "Rename" }).click()
      );

      yield* Effect.promise(() => expect.poll(focused).toBe("Inside"));

      yield* Effect.promise(() => userEvent.keyboard("{Escape}"));

      yield* Effect.promise(() => expect.poll(focused).toBe("Actions"));
    });

    yield* Effect.repeat(askAndClose, { times: 2 });
  }).pipe(Effect.scoped)
);

it.live("moves the focus in a drawer, which is a dialog itself", () =>
  Effect.gen(function* () {
    const change = yield* openList;

    yield* change({ ...before, isInDrawer: true });

    yield* press("Actions");

    yield* Effect.promise(() => expect.poll(focused).toBe("Rename"));

    yield* change({ ...withoutRow, isInDrawer: true });

    expect(focused()).toBe("Title");
  }).pipe(Effect.scoped)
);

it.live("does not take the focus from another place", () =>
  Effect.gen(function* () {
    const change = yield* openList;

    yield* Effect.sync(() => {
      page.getByRole("button", { name: "Delete" }).element().focus();
    });

    yield* press("Other");

    yield* change(withoutRow);

    expect(focused()).toBe("Other");
  }).pipe(Effect.scoped)
);

it.live("does not take the focus after a press on a text", () =>
  Effect.gen(function* () {
    const change = yield* openList;

    yield* Effect.sync(() => {
      page.getByRole("button", { name: "Delete" }).element().focus();
    });

    yield* Effect.promise(() => page.getByText("Text").click());

    yield* change(withoutRow);

    expect(document.activeElement).toBe(document.body);
  }).pipe(Effect.scoped)
);

it.live("moves the focus after a dialog whose button went away", () =>
  Effect.gen(function* () {
    const change = yield* openList;

    yield* press("Delete");

    yield* Effect.promise(() => expect.poll(focused).toBe("Inside"));

    yield* change(withoutRow);

    yield* press("Inside");

    expect(focused()).toBe("Inside");

    yield* Effect.promise(() => userEvent.keyboard("{Escape}"));

    yield* Effect.promise(() => expect.poll(focused).toBe("Title"));
  }).pipe(Effect.scoped)
);

it.live("moves the focus after a notice whose reader lost the button", () =>
  Effect.gen(function* () {
    const change = yield* openList;

    yield* change({ ...before, hasNotice: true, hasOther: false });

    yield* Effect.sync(() => {
      page.getByRole("button", { name: "Actions" }).element().focus();
    });

    yield* Effect.promise(() => userEvent.keyboard("{Tab}"));

    expect(focused()).toBe("Close");

    yield* change({ ...withoutRow, hasNotice: true, hasOther: false });

    expect(focused()).toBe("Close");

    yield* change({ ...withoutRow, hasOther: false });

    expect(focused()).toBe("Title");
  }).pipe(Effect.scoped)
);

it.live(
  "moves the focus from a button that goes away while its dialog closes",
  () =>
    Effect.gen(function* () {
      const change = yield* openList;

      yield* press("Delete");

      yield* Effect.promise(() => expect.poll(focused).toBe("Inside"));

      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
      );

      yield* change(withoutRow);

      yield* Effect.promise(() => expect.poll(focused).toBe("Title"));
    }).pipe(Effect.scoped)
);

it.live("does not take the focus when nobody was there", () =>
  Effect.gen(function* () {
    const change = yield* openList;

    yield* change(withoutRow);

    expect(document.activeElement).toBe(document.body);
  }).pipe(Effect.scoped)
);

it.live("does not take the focus when something else goes away", () =>
  Effect.gen(function* () {
    const change = yield* openList;

    yield* press("Other");

    yield* change({ ...withoutRow, hasOther: false });

    expect(document.activeElement).toBe(document.body);
  }).pipe(Effect.scoped)
);

it.live(
  "moves the focus to the row around a button, and then to the next",
  () =>
    Effect.gen(function* () {
      const container = yield* styledPlace;

      const { setProps } = yield* BrowserHost.mountEffect(
        Rows,
        { hasButton: true, hasRow: true },
        container
      );

      const change = (next: Parameters<typeof setProps>[0]) =>
        Effect.andThen(
          Effect.sync(() => {
            setProps(next);
          }),
          Effect.repeat(nextFrame, { times: 3 })
        );

      yield* press("Delete");

      yield* change({ hasButton: false, hasRow: true });

      expect(focused()).toBe("Row");

      yield* change({ hasButton: false, hasRow: false });

      expect(focused()).toBe("Title");
    }).pipe(Effect.scoped)
);
