import { Auth } from "@louver/auth/auth";
import { Authentication } from "@louver/auth/authentication";
import { ProjectPeople } from "@louver/auth/project-people";
import { Users } from "@louver/auth/users";
import * as LouverMcp from "@louver/mcp";
import { AuditLog } from "@louver/server/audit-log";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { RolesOf } from "@louver/server/maintainer";
import { Projects } from "@louver/server/projects";
import { Segments } from "@louver/server/segments";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import { set } from "evlog/effect";

/** Serves the MCP server at `/louver/mcp`. An assistant sends an access token, or signs in with OAuth. It has the roles of its user, within the limits that the user chose. */
export const McpRoutes = Layer.unwrap(
  Effect.gen(function* () {
    const { authenticate } = yield* Authentication;
    const { resourceMetadataUrl } = yield* Auth;
    const { rolesOf } = yield* Users;
    const people = yield* ProjectPeople;

    return LouverMcp.layer({
      resourceMetadataUrl,
      membersOf: Fn.flow(
        people.roles,
        Effect.catchTag("ProjectNotFound", () => Effect.succeed([]))
      ),
      authenticate: (headers) =>
        authenticate(headers).pipe(
          Effect.tap(({ user: { id, name } }) => set({ user: { id, name } })),
          Effect.map(({ roles, user }) => ({ id: user.id, roles })),
          Effect.option
        ),
    }).pipe(Layer.provide(Layer.succeed(RolesOf, rolesOf)));
  })
).pipe(
  Layer.provide([
    AuditLog.layer,
    Authentication.layer,
    Environments.layer,
    Flags.layer,
    ProjectPeople.layer,
    Projects.layer,
    Segments.layer,
  ])
);
