import { AccessTokens } from "@louver/auth/access-tokens";
import { Users } from "@louver/auth/users";
import * as LouverMcp from "@louver/mcp";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Management } from "louver/management";

/** Serves the MCP server at `/louver/mcp`. An assistant signs in with an access token and has the roles of its user. */
export const McpRoutes = Layer.unwrap(
  Effect.gen(function* () {
    const { authenticate } = yield* AccessTokens;
    const { rolesOf } = yield* Users;

    return LouverMcp.layer({
      authenticate: (headers) =>
        authenticate(headers).pipe(
          Effect.map(({ id }) => ({ id, roles: rolesOf(id) })),
          Effect.option
        ),
    });
  })
).pipe(Layer.provide([AccessTokens.layer, Management.layer]));
