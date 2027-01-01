import { Auth } from "@louver/auth/auth";
import { Authentication } from "@louver/auth/authentication";
import { ProjectPeople } from "@louver/auth/project-people";
import { Users } from "@louver/auth/users";
import { Management } from "@louver/effect/management";
import * as LouverMcp from "@louver/mcp";
import { RolesOf } from "@louver/server/maintainer";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";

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
          Effect.map(({ roles, user }) => ({ id: user.id, roles })),
          Effect.option
        ),
    }).pipe(Layer.provide(Layer.succeed(RolesOf, rolesOf)));
  })
).pipe(
  Layer.provide([Authentication.layer, Management.layer(), ProjectPeople.layer])
);
