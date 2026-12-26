import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";

import { lateComponent } from "../components/page-state/late-component.ts";
import { LateFlagAt } from "../pages/projects/flag.ts";
import { LateSegmentAt } from "../pages/projects/segment.ts";
import { WorkspaceRoute } from "../routes.ts";
import type { AppRoute } from "../routes.ts";

/** The parts of the workspace that load on their own. */
export const Late = {
  AssistantsPage: lateComponent(
    "AssistantsPage",
    () => import("../pages/assistants.ts")
  ),
  AuditLogPage: lateComponent(
    "AuditLogPage",
    () => import("../pages/projects/audit-log.ts")
  ),
  FlagsPage: lateComponent(
    "FlagsPage",
    () => import("../pages/projects/flags.ts")
  ),
  JumpSearch: lateComponent(
    "JumpSearch",
    () => import("../flags/components/jump-search.ts")
  ),
  NewProjectPage: lateComponent(
    "NewProjectPage",
    () => import("../pages/new-project.ts")
  ),
  ProfilePage: lateComponent(
    "ProfilePage",
    () => import("../pages/profile.ts")
  ),
  SegmentsPage: lateComponent(
    "SegmentsPage",
    () => import("../pages/projects/segments.ts")
  ),
  SettingsPage: lateComponent(
    "SettingsPage",
    () => import("../pages/projects/settings.ts")
  ),
  UnseenMessage: lateComponent(
    "UnseenMessage",
    () => import("./unseen-message.ts")
  ),
  UsersPage: lateComponent("UsersPage", () => import("../pages/users.ts")),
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
  Flag: [Late.FlagsPage, LateFlagAt, Late.JumpSearch],
  Assistants: [Late.AssistantsPage, Late.JumpSearch, Late.UnseenMessage],
  AuditLog: [Late.AuditLogPage, Late.JumpSearch],
  NewProject: [Late.NewProjectPage, Late.JumpSearch],
  Profile: [Late.ProfilePage, Late.JumpSearch],
  Segment: [Late.SegmentsPage, LateSegmentAt, Late.JumpSearch],
  Segments: [Late.SegmentsPage, Late.JumpSearch],
  Settings: [Late.SettingsPage, Late.JumpSearch, Late.UnseenMessage],
  Users: [Late.UsersPage, Late.JumpSearch, Late.UnseenMessage],
};

const isInWorkspace = Schema.is(WorkspaceRoute);

/** Loads the code for the page at `route`, before the page shows, and of the message about a secret where a person can make one. It never fails: a page without its code says so itself. */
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

/** Loads the code of the other pages in the background, one after the other, once the first page works. So they open at once. */
export const loadOtherPages = Subscription.make(
  "LoadOtherPages",
  Effect.forEach(
    Arr.dedupe(Arr.flatten(Rec.values(partsOf))),
    ({ preload }) => Effect.promise(preload),
    { concurrency: 1, discard: true }
  ).pipe(Stream.fromEffectDrain)
);
