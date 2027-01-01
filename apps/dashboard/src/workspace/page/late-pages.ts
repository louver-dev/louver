import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";
import * as Router from "effect/ui/Router";
import * as Subscription from "effect/ui/Subscription";

import { lateComponent } from "#dashboard/components/page-state/late-component.ts";
import { AppRoute, WorkspaceRoute } from "#dashboard/routes.ts";
import type { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";

/** The parts of the workspace that load on their own. */
export const Late = {
  AssistantsPage: lateComponent(
    "AssistantsPage",
    () => import("#dashboard/pages/assistants.ts")
  ),
  AuditLogPage: lateComponent(
    "AuditLogPage",
    () => import("#dashboard/pages/projects/audit-log.ts")
  ),
  FlagPage: lateComponent(
    "FlagPage",
    () => import("#dashboard/pages/projects/flag.ts")
  ),
  FlagsPage: lateComponent(
    "FlagsPage",
    () => import("#dashboard/pages/projects/flags.ts")
  ),
  JumpSearch: lateComponent(
    "JumpSearch",
    () => import("#dashboard/flags/components/jump-search.ts")
  ),
  MailsPage: lateComponent(
    "MailsPage",
    () => import("#dashboard/pages/mails.ts")
  ),
  NewProjectPage: lateComponent(
    "NewProjectPage",
    () => import("#dashboard/pages/new-project.ts")
  ),
  ProjectPicker: lateComponent(
    "ProjectPicker",
    () => import("#dashboard/projects/components/picker/project-picker.ts")
  ),
  ProfilePage: lateComponent(
    "ProfilePage",
    () => import("#dashboard/pages/profile.ts")
  ),
  SegmentPage: lateComponent(
    "SegmentPage",
    () => import("#dashboard/pages/projects/segment.ts")
  ),
  SegmentsPage: lateComponent(
    "SegmentsPage",
    () => import("#dashboard/pages/projects/segments.ts")
  ),
  SettingsPage: lateComponent(
    "SettingsPage",
    () => import("#dashboard/pages/projects/settings.ts")
  ),
  UnseenMessage: lateComponent(
    "UnseenMessage",
    () => import("#dashboard/workspace/unseen-message.ts")
  ),
  UsersPage: lateComponent(
    "UsersPage",
    () => import("#dashboard/pages/users.ts")
  ),
};

const partsOf: Readonly<
  Record<
    (typeof WorkspaceRoute.Type)["_tag"],
    readonly Pick<typeof Late.JumpSearch, "preload">[]
  >
> = {
  Flags: [Late.FlagsPage],
  InstallationLog: [Late.AuditLogPage, Late.JumpSearch],
  Home: [Late.FlagsPage, Late.NewProjectPage],
  Flag: [Late.FlagPage, Late.JumpSearch],
  Assistants: [Late.AssistantsPage, Late.JumpSearch],
  AuditLog: [Late.AuditLogPage, Late.JumpSearch],
  Mails: [Late.MailsPage, Late.JumpSearch],
  NewProject: [Late.NewProjectPage, Late.JumpSearch],
  Profile: [Late.ProfilePage, Late.JumpSearch],
  Segment: [Late.SegmentPage, Late.JumpSearch],
  Segments: [Late.SegmentsPage, Late.JumpSearch],
  Settings: [Late.SettingsPage, Late.JumpSearch],
  Users: [Late.UsersPage, Late.JumpSearch],
};

const isInWorkspace = Schema.is(WorkspaceRoute);

/** Loads the code that the page at `route` shows. It never fails: a page without its code says so itself. */
export const loadPage = Effect.fnUntraced(function* (
  route: typeof AppRoute.Type
) {
  if (isInWorkspace(route)) {
    yield* Effect.forEach(
      partsOf[route._tag],
      ({ preload }) => Effect.promise(preload),
      { concurrency: "unbounded", discard: true }
    );
  }
});

/** Loads the message about a secret and the code of the other pages in the background, one after the other, once the first page works. So they open at once. */
export const loadOtherPages = Subscription.make(
  "LoadOtherPages",
  Effect.forEach(
    Arr.dedupe([Late.UnseenMessage, ...Arr.flatten(Rec.values(partsOf))]),
    ({ preload }) => Effect.promise(preload),
    { concurrency: 1, discard: true }
  ).pipe(Stream.fromEffectDrain)
);

const ItemLoader = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "ItemOnHover",
  props: Schema.Struct({ project: ProjectSchema, user: UserSchema }),
  restore: false,
}).make({
  init: () => ({}),
  subscriptions: ({ props }) => [
    Router.prefetch(AppRoute.subset(["Flag", "Segment"]), {
      Flag: (route) =>
        route.params.projectKey === props.project.key
          ? [Router.page(Late.FlagPage, { ...props, route })]
          : [],
      Segment: (route) =>
        route.params.projectKey === props.project.key
          ? [Router.page(Late.SegmentPage, { ...props, route })]
          : [],
    }),
  ],
  update: (state) => state.model,
  view: (html) => html.span.class("hidden"),
});

/** Draws nothing. It loads a flag or a segment of the `project` while the pointer or the focus is on a link to it, so that a click finds it there. */
export const ItemOnHover = <M>(
  html: Html.H<M>,
  options: {
    readonly project: typeof ProjectSchema.Type | undefined;
    readonly user: Query.Result<typeof GetCurrentUser>;
  }
) =>
  Option.all({
    project: Option.fromUndefinedOr(options.project),
    user: AsyncResult.value(options.user),
  }).pipe(
    Option.map((props) => ItemLoader(html, { key: "item-on-hover", props })),
    Option.getOrUndefined
  );
