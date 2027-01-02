import { EntityKeySchema } from "@louver/contracts/key";
import type { EntityKey } from "@louver/contracts/key";
import { setPasswordPath } from "@louver/contracts/user/credentials";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Route from "effect/ui/Route";

import { ListSearchSchema } from "#dashboard/domain/list-search.ts";
import { LogSearchSchema } from "#dashboard/domain/log-search.ts";
import {
  RevisionSchema,
  SearchTextSchema,
} from "#dashboard/domain/search-fields.ts";
import { NoticeSchema } from "#dashboard/domain/session/notice.ts";

const inProject = { params: { projectKey: EntityKeySchema } };

/** Where the browser saves the language, the time zone and the theme of the visitor. */
export const preferencesAddress = "/louver/preferences";

/** The pages of the dashboard. Print every link with it: `AppRoute.Flags.href({ params: { projectKey } })`. */
export const AppRoute = Route.union({
  Assistants: Route.make("/assistants", {
    search: {
      assistants: ListSearchSchema.fields.query,
      tokens: ListSearchSchema.fields.query,
    },
  }),
  AuditLog: Route.make("/projects/:projectKey/audit-log", {
    ...inProject,
    search: Struct.omit(LogSearchSchema.fields, ["scope"]),
  }),
  Consent: Route.make("/consent", {
    search: {
      client_id: Schema.optional(Schema.String),
      redirect_uri: Schema.optional(Schema.String),
      scope: Schema.optional(Schema.String),
      sig: Schema.optional(Schema.String),
    },
  }),
  DeleteKey: Route.make("/delete-key"),
  Flag: Route.make("/projects/:projectKey/flags/:flagKey", {
    params: { flagKey: EntityKeySchema, projectKey: EntityKeySchema },
    search: {
      env: Schema.optionalKey(EntityKeySchema),
      revision: Schema.optionalKey(RevisionSchema),
      view: Schema.optionalKey(Schema.Literals(["history", "variants"])),
    },
  }),
  Flags: Route.make("/projects/:projectKey/flags", {
    ...inProject,
    search: ListSearchSchema.fields,
  }),
  Home: Route.make("/"),
  InstallationLog: Route.make("/audit-log", {
    search: Struct.omit(LogSearchSchema.fields, ["env", "scope"]),
  }),
  Mails: Route.make("/mails"),
  NewProject: Route.make("/new-project"),
  Profile: Route.make("/profile"),
  Segment: Route.make("/projects/:projectKey/segments/:segmentKey", {
    params: { projectKey: EntityKeySchema, segmentKey: EntityKeySchema },
    search: {
      env: Schema.optionalKey(EntityKeySchema),
      flags: Schema.optionalKey(SearchTextSchema),
      revision: Schema.optionalKey(RevisionSchema),
      view: Schema.optionalKey(Schema.Literals(["history", "uses"])),
    },
  }),
  Segments: Route.make("/projects/:projectKey/segments", {
    ...inProject,
    search: {
      env: Schema.optionalKey(EntityKeySchema),
      query: ListSearchSchema.fields.query,
    },
  }),
  SetPassword: Route.make(setPasswordPath),
  Settings: Route.make("/projects/:projectKey/settings", {
    ...inProject,
    search: {
      env: Schema.optionalKey(EntityKeySchema),
      query: ListSearchSchema.fields.query,
      view: Schema.optionalKey(
        Schema.Literals(["attributes", "members", "project", "sdk-keys"])
      ),
    },
  }),
  SignIn: Route.make("/sign-in", {
    search: {
      next: Schema.optional(Schema.String),
      notice: Schema.optional(NoticeSchema),
    },
  }),
  Users: Route.make("/users", {
    search: { query: ListSearchSchema.fields.query },
  }),
  NotFound: Route.make("/*"),
});

/** The page of a flag, in the environment that `search` has. */
export const flagRoute = (options: {
  readonly flagKey: EntityKey;
  readonly projectKey: EntityKey;
  readonly search: { readonly env?: EntityKey };
}) => {
  const { flagKey, projectKey, search } = options;

  return AppRoute.Flag({
    params: { flagKey, projectKey },
    search: Struct.pick(search, ["env"]),
  });
};

/** Whether a page is for people who are not signed in. */
export const isPublic = Schema.is(
  AppRoute.subset(["NotFound", "SetPassword", "SignIn"])
);

/** The pages beside the navigation. The others fill the window. */
export const WorkspaceRoute = AppRoute.subset([
  "Assistants",
  "AuditLog",
  "DeleteKey",
  "Flag",
  "Flags",
  "Home",
  "InstallationLog",
  "Mails",
  "NewProject",
  "Profile",
  "Segment",
  "Segments",
  "Settings",
  "Users",
]);

const searchOf = (address: string) =>
  /^[^#?]*(?<search>\?[^#]*)/u.exec(address)?.groups?.["search"] ?? "";

/**
 * Where a person goes after the sign-in, from the `next` in the address of the sign-in. The server
 * and the browser both ask here. An address that is not a page of the dashboard leads to the start
 * page.
 *
 * To open `page`, use `address`. It is always on this server, and for the consent it keeps
 * everything that the assistant has signed.
 */
export const afterSignIn = (next = "/") => {
  const page = AppRoute.resolve(next).pipe(
    Option.map(({ route }) => route),
    Option.filter((route) => !isPublic(route)),
    Option.getOrElse(() => AppRoute.Home())
  );

  return {
    address: AppRoute.guards.Consent(page)
      ? `${AppRoute.printPath(page)}${searchOf(next)}`
      : AppRoute.print(page),
    page,
  };
};
