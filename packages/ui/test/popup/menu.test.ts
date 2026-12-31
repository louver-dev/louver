import { expect, it, layer } from "@effect/vitest";
import { Menu } from "@louver/ui/menu";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlServer from "effect/ui/html/HtmlServer";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({
  PickedAction: { action: Schema.String },
  ToggledMenu: { isOpen: Schema.Boolean },
});

const Account = Html.component({
  message: Message,
  model: Schema.Struct({ isOpen: Schema.Boolean, picked: Schema.String }),
  name: "Account",
}).make({
  init: () => ({ isOpen: false, picked: "nothing" }),
  update: {
    PickedAction: (state, { action }) => state.evolve({ picked: action }),
    ToggledMenu: (state, { isOpen }) => state.evolve({ isOpen }),
  },
  view: (html, { isOpen, picked }) =>
    html.div(
      Menu(html, {
        isOpen,
        items: [
          { href: "/profile", icon: "person", label: "Profile", value: "open" },
          {
            icon: "sign-out",
            label: "Sign out",
            separated: true,
            value: "leave",
          },
        ],
        onPick: (action) => Message.PickedAction({ action }),
        onToggle: (open) => Message.ToggledMenu({ isOpen: open }),
        trigger: html.button.children("Mira"),
      }),
      html.p.attr("role", "status").children(`Picked ${picked}`)
    ),
});

const Projects = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "Projects",
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) =>
    Menu(html, {
      isOpen: true,
      items: [
        { isCurrent: true, label: "Kiosk", value: "kiosk" },
        { label: "Bakery", value: "bakery" },
      ],
      onPick: (action) => Message.PickedAction({ action }),
      onToggle: (isOpen) => Message.ToggledMenu({ isOpen }),
      trigger: html.button.children("Projects"),
    }),
});

const trigger = HtmlLocator.role("button", { name: "Mira" });
const profile = HtmlLocator.role("menuitem", { name: "Profile" });
const signOut = HtmlLocator.role("menuitem", { name: "Sign out" });

it.effect("is only a button in the HTML of the server", () =>
  Effect.gen(function* () {
    const { html } = yield* HtmlServer.renderToHtml(Account, {});

    expect(html).toContain("Mira");

    expect(html).not.toContain("Sign out");
  })
);

layer(TestHost.layer(), { buildPerTest: true })("Menu", (test) => {
  test.effect("opens, moves and picks with the keyboard", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Account, {});

      yield* play.keydown(trigger, "ArrowDown");

      yield* play.expect(profile).toHaveAttribute("href", "/profile");

      yield* play.keydown(profile, "ArrowDown");

      yield* play.keydown(signOut, "Enter");

      yield* play.expect(HtmlLocator.role("status")).toHaveText("Picked leave");

      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false");
    })
  );

  test.effect("closes on Escape without a pick", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Account, {});

      yield* play.keydown(trigger, "ArrowDown");

      yield* play.keydown(profile, "Escape");

      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false");

      yield* play
        .expect(HtmlLocator.role("status"))
        .toHaveText("Picked nothing");
    })
  );

  test.effect("says which item is in use", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Projects, {});

      yield* play
        .expect(HtmlLocator.role("menuitem", { name: "Kiosk" }))
        .toHaveAttribute("aria-current", "true");

      yield* play
        .expect(HtmlLocator.role("menuitem", { name: "Bakery" }))
        .toHaveAttribute("aria-current", false);
    })
  );
});
