# @louver/mcp

Let an AI assistant, such as Claude, manage the feature flags of your app. You can ask it, for example: "Turn on new-checkout for 10 percent of the users."

You add one [MCP](https://modelcontextprotocol.io) endpoint to an app that uses [`@louver/effect`](../effect/README.md). MCP is the protocol that connects assistants to other software.

> [!WARNING]
> Louver is in development and not on npm yet. An update can break your app, so use fixed versions.

If you run the [Louver server](../../infra/README.md), you do not need this package. The server already has the endpoint.

## Quick start

1. Create a secret token with at least 32 characters and no spaces:

   ```sh
   export LOUVER_MCP_TOKEN=$(openssl rand -hex 32)
   ```

2. Add the endpoint to your app. This example needs `@louver/mcp`, `@louver/effect`, `effect`, `@effect/platform-node`, and `@effect/sql-sqlite-node`.

   ```ts
   // server.ts
   import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
   import * as Louver from "@louver/effect/sqlite/node";
   import * as LouverMcp from "@louver/mcp";
   import * as Config from "effect/Config";
   import * as HttpRouter from "effect/http/HttpRouter";
   import * as Layer from "effect/Layer";

   import { NodeServer } from "./node-server.ts";

   const Mcp = LouverMcp.layerToken({
     token: Config.Redacted("LOUVER_MCP_TOKEN"),
   });

   const Server = HttpRouter.serve(Mcp).pipe(
     Layer.provide(Louver.layer({ file: "louver.db" })),
     Layer.provide(NodeServer)
   );

   NodeRuntime.runMain(Layer.launch(Server));
   ```

   `NodeServer` is the HTTP server of your Effect app. To create one, use `NodeHttpServer.layer`, as in this [example from Effect](https://github.com/Effect-TS/effect/blob/effect@4.2.3/ai-docs/src/01_effect/06_running/20_layer-launch.ts). If your app has routes already, merge them: `HttpRouter.serve(Layer.merge(routes, Mcp))`.

3. Start the app, and connect your assistant. If your app does not use port 3000, change the port in the address. For Claude Code:

   ```sh
   claude mcp add --transport http louver http://localhost:3000/louver/mcp \
     --header "Authorization: Bearer $LOUVER_MCP_TOKEN"
   ```

Everyone who has the token can change all flags. In production, serve the endpoint over HTTPS.

## Give each user their own rights

To use the users of your app, replace `layerToken` with `layer`. Louver calls `authenticate` for each request. Return the user, or return `Option.none()` to refuse the request.

```ts
// authenticate.ts
import type { ProjectId } from "@louver/effect/id";
import * as LouverMcp from "@louver/mcp";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import * as Option from "effect/Option";
import * as Str from "effect/String";

type Role = "admin" | "editor" | "viewer";

/** The users of your app. */
export class Users extends Context.Service<
  Users,
  {
    readonly findByToken: (
      token: string
    ) => Effect.Effect<Option.Option<{ readonly id: string }>>;
    readonly rolesOf: (
      id: string
    ) => Effect.Effect<ReadonlyMap<typeof ProjectId.Type, Role>>;
  }
>()("shop/users") {}

const authenticate = Effect.fnUntraced(function* (headers: Headers.Headers) {
  const users = yield* Users;

  const token = Headers.get(headers, "authorization").pipe(
    Option.filter(Str.startsWith("Bearer ")),
    Option.map(Str.replace("Bearer ", ""))
  );

  if (Option.isNone(token)) {
    return Option.none();
  }

  const user = yield* users.findByToken(token.value);

  return Option.map(user, ({ id }) => ({ id, roles: users.rolesOf(id) }));
});

export const Mcp = LouverMcp.layer({ authenticate });
```

- `id` appears in the history of a flag or a segment, and in the audit log.
- `roles` has the role of the user for the id of each project. For an owner, who can do everything, use `"everything"`.

If you pass `roles` as an effect, Louver runs it for each check. A user who loses a role then loses it immediately.

## Let users sign in with OAuth

With OAuth, users sign in in the browser and copy no token. Your app needs an OAuth server that follows the [authorization rules of MCP](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization).

Set `resourceMetadataUrl` to the address of your [protected resource metadata](https://datatracker.ietf.org/doc/html/rfc9728). The assistant uses it to find your sign-in page. In `authenticate`, make sure that the token comes from your OAuth server.

```ts
LouverMcp.layer({
  authenticate,
  resourceMetadataUrl:
    "https://shop.example.com/.well-known/oauth-protected-resource/louver/mcp",
});
```

## Tools

| Tool                 | What it does                              | Role     |
| -------------------- | ----------------------------------------- | -------- |
| `list_projects`      | Lists projects and their environments     | `viewer` |
| `list_flags`         | Finds flags by key, name, or tag          | `viewer` |
| `get_flag`           | Shows a flag in each environment          | `viewer` |
| `flag_history`       | Shows who configured a flag, and when     | `viewer` |
| `explain_flag`       | Shows what a user gets, and why           | `viewer` |
| `list_segments`      | Lists the segments of a project           | `viewer` |
| `get_segment`        | Shows who is in a segment                 | `viewer` |
| `segment_history`    | Shows who changed a segment, and when     | `viewer` |
| `audit_log`          | Lists who changed what in a project       | `viewer` |
| `list_members`       | Lists who can see a project, with roles   | `viewer` |
| `create_flag`        | Creates a flag, which is off everywhere   | `editor` |
| `update_flag`        | Changes the name, tags, or variants       | `editor` |
| `delete_flag`        | Deletes a flag in all environments        | `editor` |
| `turn_flag`          | Turns a flag on or off in one environment | `editor` |
| `save_flag_config`   | Saves targets, rules, and percentages     | `editor` |
| `create_segment`     | Creates a segment, which is empty         | `editor` |
| `update_segment`     | Changes the name or the description       | `editor` |
| `save_segment`       | Saves who is in a segment                 | `editor` |
| `delete_segment`     | Deletes a segment that no flag uses       | `editor` |
| `create_environment` | Creates an environment                    | `admin`  |
| `create_project`     | Creates a project with its environments   | owner    |

A segment is a group of users that the rules of many flags can use.

In an environment that only admins can change, `turn_flag`, `save_flag_config`, and `save_segment` need the role `admin`. In a project with such an environment, an `editor` also cannot delete flags and segments, or change the variants of a flag.

If someone else saved a change after the assistant read it, `update_flag`, `save_flag_config`, and `save_segment` save nothing. The assistant then reads it again.

`audit_log` can select changes by flag, by user, by environment, and by what changed. It finds the changes of one flag only while the flag exists. The log is empty if your app does not set `audit: true` in `Louver.layer`.

`list_members` is there on the Louver server. In your own app, pass `membersOf` to `LouverMcp.layer`, because only your app knows its users. No tool can change a role.

No tool shows an SDK key, because the secret would appear in the chat. To create one, use `Management.createSdkKey`.

The endpoint is `/louver/mcp`. To change it, set `path`.

If your assistant uses an MCP version before `2026-07-28`, it must connect again after a restart of the app.
