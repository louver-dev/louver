import { AccessTokens } from "@louver/auth/access-tokens";
import { Auth } from "@louver/auth/auth";
import { Users } from "@louver/auth/users";
import type { ProjectId } from "@louver/contracts/id";
import { Management } from "@louver/effect/management";
import * as LouverMcp from "@louver/mcp";
import { RolesOf } from "@louver/server/maintainer";
import { Members } from "@louver/server/members";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";

/** Serves the MCP server at `/louver/mcp`. An assistant sends an access token, or signs in with OAuth. It has the roles of its user. */
export const McpRoutes = Layer.unwrap(
  Effect.gen(function* () {
    const { authenticate } = yield* AccessTokens;
    const { resourceMetadataUrl } = yield* Auth;
    const { list, rolesOf } = yield* Users;
    const members = yield* Members;

    const membersOf = Effect.fnUntraced(function* (projectId: ProjectId) {
      const users = yield* list;

      const known = yield* members
        .list(projectId)
        .pipe(Effect.catchTag("ProjectNotFound", () => Effect.succeed([])));

      const roles = Record.fromIterableWith(known, ({ role, userId }) => [
        userId,
        role,
      ]);

      return Arr.flatMap(users, ({ id, name, owner }) => {
        const role = owner ? ("owner" as const) : roles[id];

        return role === undefined ? [] : [{ id, name, role }];
      });
    });

    return LouverMcp.layer({
      membersOf,
      resourceMetadataUrl,
      authenticate: (headers) =>
        authenticate(headers).pipe(
          Effect.map(({ id }) => ({ id, roles: rolesOf(id) })),
          Effect.option
        ),
    }).pipe(Layer.provide(Layer.succeed(RolesOf, rolesOf)));
  })
).pipe(Layer.provide([AccessTokens.layer, Management.layer()]));
