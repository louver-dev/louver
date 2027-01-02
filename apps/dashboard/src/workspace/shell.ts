import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import { Brand } from "@louver/ui/brand";
import { IconButton } from "@louver/ui/button";
import { Drawer } from "@louver/ui/drawer";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

import {
  afterBack,
  oneOpen,
} from "#dashboard/components/page-state/open-menus.ts";
import { WhenChanged } from "#dashboard/components/page-state/when-changed.ts";
import { Question } from "#dashboard/components/question.ts";
import type { SigningOutSchema } from "#dashboard/flag-config/drafts/signing-out.ts";
import {
  SigningOut,
  SigningOutMessage,
} from "#dashboard/flag-config/drafts/signing-out.ts";
import { AppRoute, WorkspaceRoute } from "#dashboard/routes.ts";
import { Session } from "#dashboard/session/services/session.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { Account } from "./account.ts";
import { Navigation, projectMenuKind } from "./navigation.ts";
import { sameArea } from "./project-menu/project-menu.ts";

const Events = UiSchema.TaggedEnum({
  PickedProject: { route: WorkspaceRoute },
});

const MenuSchema = Schema.Literals(["account", "projects"]);

const Message = UiSchema.TaggedEnum({
  ChangedPage: {},
  ChangedProjectMenu: {},
  ConfirmedSignOut: {},
  PickedProject: { project: ProjectSchema },
  PressedSignOut: {},
  PressedSkip: {},
  ToggledDrawer: { isOpen: Schema.Boolean },
  ToggledMenu: { isOpen: Schema.Boolean, menu: MenuSchema },
  ToggledQuestion: { isOpen: Schema.Boolean },
});

const Content = Html.ref("Content", "main");

const noProjects = { rows: [], total: 0 };

const Definition = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    isDrawerOpen: Schema.Boolean,
    openMenu: Schema.Option(MenuSchema),
  }),
  name: "Shell",
  props: Schema.Struct({
    project: Schema.optional(ProjectSchema),
    projects: Schema.optional(
      Schema.Struct({
        rows: Schema.Array(ProjectSchema),
        total: Schema.Natural,
      })
    ),
    route: WorkspaceRoute,
    user: Schema.optional(UserSchema),
  }),
  reads: { i18n: Texts, signingOut: SigningOut },
  restore: false,
  slots: ["page"],
});

const signOutTexts = (
  { text }: Translator,
  { question, stage }: typeof SigningOutSchema.Type
) => {
  const isUnsure = stage === "unsure";
  const silence = isUnsure ? text("form.unavailable") : undefined;

  if (question === "drafts") {
    return {
      problem: stage === "failed" ? text("account.signOutFailed") : silence,
      text: text("draft.signOut.text"),
      title: text("draft.signOut.title"),
    };
  }

  return {
    problem: silence,
    text: text(isUnsure ? "account.signOutUnsure" : "account.signOutFailed"),
    title: text(isUnsure ? "account.maybeSignedOut" : "account.stillSignedIn"),
  };
};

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

const view = Definition.view((html, { isDrawerOpen, openMenu }) => {
  const { i18n, signingOut } = html.reads;
  const isLosingDrafts = signingOut.question === "drafts";
  const { project, projects = noProjects, route, user } = html.props;

  const sidebar = (isRail: boolean) => {
    const isInSight = isDrawerOpen !== isRail;

    const isOpenHere = (menu: typeof MenuSchema.Type) =>
      isInSight && Option.contains(openMenu, menu);

    return user === undefined
      ? []
      : [
          Navigation(html, {
            isOwner: user.owner,
            isProjectsOpen: isOpenHere("projects"),
            onPickProject: (picked) =>
              Message.PickedProject({ project: picked }),
            onToggleProjects: (isOpen) =>
              Message.ToggledMenu({ isOpen, menu: "projects" }),
            i18n,
            isRail,
            project,
            projects,
            route,
          }),
          Account(html, {
            isOpen: isOpenHere("account"),
            onSignOut: Message.PressedSignOut(),
            onToggle: (isOpen) =>
              Message.ToggledMenu({ isOpen, menu: "account" }),
            i18n,
            isRail,
            user,
          }),
        ];
  };

  return html.div
    .class(
      "grid min-h-dvh grid-cols-[14.5rem_minmax(0,1fr)] max-wide:grid-cols-[4.3125rem_minmax(0,1fr)] max-desktop:flex max-desktop:flex-col"
    )
    .children(
      html.a
        .attr("href", "#content")
        .on("click", Message.PressedSkip())
        .class(
          "fixed top-2 left-2 z-10 rounded-md bg-primary px-3 py-2 font-semibold text-on-primary no-underline not-focus-visible:sr-only"
        )
        .children(i18n.text("navigation.skip")),
      html.header
        .class(
          "sticky top-0 z-2 flex h-dvh [anchor-name:--sidebar] flex-col border-e border-line bg-rail max-desktop:hidden"
        )
        .children(home(html, "rail"), ...sidebar(true)),
      html.header
        .class(
          "flex items-center justify-between border-b border-line bg-rail pe-4 desktop:hidden max-tablet:has-[+main_search]:border-transparent"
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
        .ref(Content)
        .id("content")
        .attrs({
          inert:
            signingOut.isRunning && !AppRoute.guards.Profile(route)
              ? ""
              : undefined,
          tabindex: "-1",
        })
        .class("min-w-0 transition-opacity inert:opacity-60 inert:delay-300")
        .children(html.slots.page),
      Question(html, {
        i18n,
        confirm: i18n.text(
          isLosingDrafts ? "draft.signOut.confirm" : "account.signOut"
        ),
        isBusy: signingOut.isRunning,
        isOpen: signingOut.stage !== "idle",
        onConfirm: Message.ConfirmedSignOut(),
        onToggle: (isOpen) => Message.ToggledQuestion({ isOpen }),
        ...signOutTexts(i18n, signingOut),
      }),
      WhenChanged(html, {
        onEmit: { ChangedValue: () => Message.ChangedPage() },
        props: { value: AppRoute.print(route) },
      }),
      WhenChanged(html, {
        key: "project-menu",
        onEmit: { ChangedValue: () => Message.ChangedProjectMenu() },
        props: {
          value: projectMenuKind({
            isOwner: user?.owner === true,
            project,
            projects,
          }),
        },
      })
    );
});

const ShellNoDeps = Definition.make({
  init: () => ({
    isDrawerOpen: false,
    openMenu: Option.none(),
  }),
  subscriptions: () => [
    afterBack(Message.ChangedPage()),
    Subscription.make(
      "ExtendSession",
      Stream.fromEffectDrain(Session.use(({ extend }) => Effect.ignore(extend)))
    ),
  ],
  update: {
    ChangedPage: (state) =>
      state.evolve({ isDrawerOpen: false, openMenu: Option.none() }),
    ChangedProjectMenu: (state) =>
      state.evolve({
        openMenu: Option.filter((menu) => menu !== "projects"),
      }),
    ConfirmedSignOut: (state) =>
      state.send(SigningOut, SigningOutMessage.ConfirmedSignOut()),
    PickedProject: (state, { project }) =>
      state.emit(
        Events.PickedProject({
          route: sameArea(state.props.route, project.key),
        })
      ),
    PressedSignOut: (state) =>
      state.send(SigningOut, SigningOutMessage.PressedSignOut()),
    PressedSkip: (state) =>
      state.run(HtmlCommand.focus(Content, () => Component.noop)),
    ToggledDrawer: (state, { isOpen }) =>
      state.evolve({ isDrawerOpen: isOpen, openMenu: Option.none() }),
    ToggledMenu: (state, { isOpen, menu }) =>
      state.evolve({
        openMenu: oneOpen(menu, isOpen),
      }),
    ToggledQuestion: (state, { isOpen }) => {
      if (isOpen) {
        return state.model;
      }

      return state.send(SigningOut, SigningOutMessage.ClosedQuestion());
    },
  },
  view,
});

/**
 * The navigation with the menus of the projects and of the account, and the page beside them. It keeps the session alive,
 * and it signs out. Without a `user`, the navigation is empty. `PickedProject` says to which page the
 * person wants to go.
 */
export const Shell = Component.provide(ShellNoDeps, Session.layer);
