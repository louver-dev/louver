import { AccessTokens } from "@louver/auth/access-tokens";
import { Auth } from "@louver/auth/auth";
import { Users } from "@louver/auth/users";
import { Management } from "@louver/effect/management";
import * as LouverMcp from "@louver/mcp";
import { RolesOf } from "@louver/server/maintainer";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

/** Serves the MCP server at `/louver/mcp`. An assistant sends an access token, or signs in with OAuth. It has the roles of its user. */
export const McpRoutes = Layer.unwrap(
  Effect.gen(function* () {
    const { authenticate } = yield* AccessTokens;
    const { resourceMetadataUrl } = yield* Auth;
    const { rolesOf } = yield* Users;

    return LouverMcp.layer({
      resourceMetadataUrl,
      authenticate: (headers) =>
        authenticate(headers).pipe(
          Effect.map(({ id }) => ({ id, roles: rolesOf(id) })),
          Effect.option
        ),
    }).pipe(Layer.provide(Layer.succeed(RolesOf, rolesOf)));
  })
).pipe(Layer.provide([AccessTokens.layer, Management.layer()]));
