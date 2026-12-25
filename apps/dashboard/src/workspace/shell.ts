import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import { Brand } from "@louver/ui/brand";
import { IconButton } from "@louver/ui/button";
import { Drawer } from "@louver/ui/drawer";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

import { Texts } from "../i18n.ts";
import { AppRoute, WorkspaceRoute } from "../routes.ts";
import { Session } from "../session/services/session.ts";
import { Account } from "./account.ts";
import { Navigation } from "./navigation.ts";

const Message = UiSchema.TaggedEnum({
  ChangedPage: {},
  PressedSignOut: {},
  SignedOut: {},
  ToggledAccount: { isOpen: Schema.Boolean },
  ToggledDrawer: { isOpen: Schema.Boolean },
});

class SignOut extends Command.Service<SignOut>()("session/SignOut", {
  args: {},
  success: Message,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Session,
      ({ signOut }) =>
        () =>
          signOut.pipe(Effect.ignore, Effect.as(Message.SignedOut()))
    )
  );
}

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({
    isAccountOpen: Schema.Boolean,
    isDrawerOpen: Schema.Boolean,
  }),
  name: "Shell",
  props: Schema.Struct({
    project: Schema.optional(ProjectSchema),
    route: WorkspaceRoute,
    user: Schema.optional(UserSchema),
  }),
  reads: { i18n: Texts },
  slots: ["page"],
});

const home = Definition.fragment((html, place: "bar" | "drawer" | "rail") =>
  html.a
    .attrs({
      "aria-label": html.reads.i18n.text("navigation.home"),
      href: AppRoute.Home.href(),
    })
    .class(
      "flex h-15 flex-none items-center px-6 text-ink no-underline focus-visible:-outline-offset-6",
      place === "bar" && "max-tablet:h-13 max-tablet:px-4",
      place === "rail" && "max-wide:justify-center max-wide:px-0"
    )
    .children(Brand(html, { isRail: place === "rail" }))
);

const view = Definition.view((html, { isAccountOpen, isDrawerOpen }) => {
  const { i18n } = html.reads;
  const { project, route, user } = html.props;

  const sidebar = (isRail: boolean) =>
    user === undefined
      ? []
      : [
          Navigation(html, {
            isOwner: user.owner,
            i18n,
            isRail,
            project,
            route,
          }),
          Account(html, {
            isOpen: isAccountOpen && isDrawerOpen !== isRail,
            onSignOut: Message.PressedSignOut(),
            onToggle: (isOpen) => Message.ToggledAccount({ isOpen }),
            i18n,
            isRail,
            user,
          }),
        ];

  return html.div
    .class(
      "grid min-h-dvh grid-cols-[14.5rem_minmax(0,1fr)] max-wide:grid-cols-[4.3125rem_minmax(0,1fr)] max-desktop:flex max-desktop:flex-col"
    )
    .children(
      html.a
        .attr("href", "#content")
        .class(
          "fixed top-2 left-2 z-10 rounded-md bg-primary px-3 py-2 font-semibold text-on-primary no-underline not-focus-visible:sr-only"
        )
        .children(i18n.text("navigation.skip")),
      html.header
        .class(
          "sticky top-0 z-2 flex h-dvh flex-col border-e border-line bg-rail max-desktop:hidden"
        )
        .children(home(html, "rail"), ...sidebar(true)),
      html.header
        .class(
          "flex items-center justify-between border-b border-line bg-rail pe-4 desktop:hidden"
        )
        .children(
          home(html, "bar"),
          Drawer(html, {
            children: (close) => [
              html.div.class("flex items-center justify-between pe-4").children(
                home(html, "drawer"),
                IconButton(html, {
                  element: close,
                  icon: "close",
                  label: i18n.text("navigation.closeMenu"),
                })
              ),
              ...sidebar(false),
            ],
            isOpen: isDrawerOpen,
            label: i18n.text("navigation.menu"),
            onToggle: (isOpen) => Message.ToggledDrawer({ isOpen }),
            trigger: (open) =>
              IconButton(html, {
                element: open,
                icon: "menu",
                label: i18n.text("navigation.menu"),
              }),
          })
        ),
      html.main
        .id("content")
        .attr("tabindex", "-1")
        .class("min-w-0")
        .children(html.slots.page)
    );
});

const ShellNoDeps = Definition.make({
  init: () => ({ isAccountOpen: false, isDrawerOpen: false }),
  onPropsChange: (props, previous) =>
    AppRoute.print(props.route) === AppRoute.print(previous.route)
      ? undefined
      : Message.ChangedPage(),
  subscriptions: () => [
    Subscription.make(
      "ExtendSession",
      Stream.fromEffectDrain(Session.use(({ extend }) => Effect.ignore(extend)))
    ),
  ],
  update: {
    ChangedPage: (state) =>
      state.evolve({ isAccountOpen: false, isDrawerOpen: false }),
    PressedSignOut: (state) => state.run(SignOut.make()),
    SignedOut: (state) =>
      state.run(
        Router.Load.make({ href: AppRoute.SignIn.href() }).pipe(Command.asNoop)
      ),
    ToggledAccount: (state, { isOpen }) =>
      state.evolve({ isAccountOpen: isOpen }),
    ToggledDrawer: (state, { isOpen }) =>
      state.evolve({ isAccountOpen: false, isDrawerOpen: isOpen }),
  },
  view,
});

/**
 * The navigation, the menu of the account and the page beside them. It keeps the session alive,
 * and it signs out. Without a `user`, the navigation is empty.
 */
export const Shell = Component.provide(
  ShellNoDeps,
  SignOut.layer.pipe(Layer.provideMerge(Session.layer))
);
