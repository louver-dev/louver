# @louver/mcp

Lets an AI assistant, such as Claude, manage the feature flags of your app. The assistant can create flags, turn them on, start a rollout, and look up who changed a flag. It connects over [MCP](https://modelcontextprotocol.io), the protocol that connects assistants to other software.

`@louver/mcp` adds one endpoint to an [Effect](https://effect.website) app that runs [`@louver/effect`](../effect/README.md). It works in Node, Bun, and Cloudflare Durable Objects. It is not on npm yet.

## Add the endpoint

1. Set up Louver in your app, as the [README of `@louver/effect`](../effect/README.md) shows. The endpoint needs `Management` from `@louver/effect/management`.

2. Write `authenticate`. Louver calls it for every request with the headers of the request. Return the user and their roles. If you return `Option.none()`, the request gets the status 401.

3. Add `LouverMcp.layer` to the `HttpRouter` of your app.

4. Serve the app over HTTPS. The assistant sends a secret token with each request.

This example runs on Node with SQLite. It needs `@louver/mcp`, `@louver/effect`, `effect`, `@effect/platform-node`, and `@effect/sql-sqlite-node`. It accepts one token from the environment variable `LOUVER_MCP_TOKEN` and lets its owner do everything.

```ts
// src/server.ts
import { createServer } from "node:http";

import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as Embedded from "@louver/effect/embedded";
import { Management } from "@louver/effect/management";
import * as Sqlite from "@louver/effect/sqlite/node";
import * as LouverMcp from "@louver/mcp";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

const LouverLive = Embedded.layer({
  environment: "production",
  project: "shop",
}).pipe(
  Layer.provideMerge(Management.layer),
  Layer.provideMerge(Sqlite.layerFromFile("louver.db"))
);

const Mcp = Layer.unwrap(
  Effect.map(Config.Redacted("LOUVER_MCP_TOKEN"), (token) =>
    LouverMcp.layer({
      authenticate: ({ authorization }) =>
        Effect.succeed(
          authorization === `Bearer ${Redacted.value(token)}`
            ? Option.some({
                id: "ada",
                roles: Effect.succeed("everything" as const),
              })
            : Option.none()
        ),
    })
  )
);

const Server = HttpRouter.serve(Mcp).pipe(
  Layer.provide(LouverLive),
  Layer.provide(NodeHttpServer.layer(createServer, { port: 3000 }))
);

NodeRuntime.runMain(Layer.launch(Server));
```

The endpoint is `/louver/mcp`. To change it, set `path`.

## Connect an assistant

Give the assistant the address and the token. For Claude Code:

```sh
claude mcp add --transport http louver https://shop.example.com/louver/mcp \
  --header "Authorization: Bearer $LOUVER_MCP_TOKEN"
```

Then ask it, for example, "Turn on new-checkout for 10 percent of the users in production".

## Give each user their own rights

The `id` that `authenticate` returns appears in the history of a flag and in the audit log. `roles` decides what the assistant can do for this user:

- `"everything"` is for an owner. Only an owner can create projects.
- A `Map` has the role of the user for the id of each project: `viewer`, `editor`, or `admin`.

A viewer reads, an editor also changes flags, and an admin also creates environments. The assistant does not learn that a project exists if the user has no role in it. Louver runs `roles` again for each check, so a user who loses a role loses it at once.

```ts
// src/authenticate.ts

import type { ProjectId } from "@louver/effect/id";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type * as Headers from "effect/http/Headers";
import * as Option from "effect/Option";

/** The users of your app. */
export class Users extends Context.Service<
  Users,
  {
    readonly findByToken: (
      token: string
    ) => Effect.Effect<Option.Option<{ readonly id: string }>>;
    readonly rolesOf: (
      id: string
    ) => Effect.Effect<
      ReadonlyMap<typeof ProjectId.Type, "admin" | "editor" | "viewer">
    >;
  }
>()("shop/users") {}

export const authenticate = Effect.fnUntraced(function* (
  headers: Headers.Headers
) {
  const users = yield* Users;
  const token = (headers["authorization"] ?? "").replace("Bearer ", "");

  return Option.map(yield* users.findByToken(token), ({ id }) => ({
    id,
    roles: users.rolesOf(id),
  }));
});
```

Pass it to the layer with `LouverMcp.layer({ authenticate })`, and provide `Users` to that layer.

## Let users sign in with OAuth

An assistant can also ask its user to sign in, so the user copies no token. For this, your app needs an OAuth server that follows the [authorization rules of MCP](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization).

Set `resourceMetadataUrl` to the address of your [protected resource metadata](https://datatracker.ietf.org/doc/html/rfc9728). Louver sends it with the status 401, and the assistant finds your sign-in there. In `authenticate`, check the token that your OAuth server gave the assistant.

```ts
LouverMcp.layer({
  authenticate,
  resourceMetadataUrl:
    "https://shop.example.com/.well-known/oauth-protected-resource/louver/mcp",
});
```

## Tools

The assistant uses the keys of projects, environments, and flags, not their ids.

| Tool | What it does | Needs |
| --- | --- | --- |
| `list_projects` | Lists the projects of the user and their environments | `viewer` |
| `create_project` | Creates a project | owner |
| `create_environment` | Creates an environment | `admin` |
| `list_flags` | Lists the flags of a project | `viewer` |
| `get_flag` | Shows a flag and its configuration in each environment | `viewer` |
| `create_flag` | Creates a flag, which is off in all environments | `editor` |
| `update_flag` | Changes the name, description, or variants of a flag | `editor` |
| `delete_flag` | Deletes a flag in all environments | `editor` |
| `turn_flag` | Turns a flag on or off in one environment | `editor` |
| `save_flag_config` | Saves targets, rules, and rollouts for one environment | `editor` |
| `flag_history` | Shows who changed a flag in one environment, and when | `viewer` |

In an environment that only admins can change, a change of what it serves needs `admin`.

If somebody else changed a flag after the assistant read it, or replaced it with a new flag with the same key, `update_flag` and `save_flag_config` save nothing. The assistant then reads the flag again.

Each tool call writes a log entry with the name of the tool and `success` or `refused`.

MCP versions before `2026-07-28` use sessions, which the server keeps in memory. After a restart, the assistant must connect again. A Cloudflare Durable Object also loses them after a short time without requests.

No tool creates or shows an SDK key, because its secret would appear in the chat. Create SDK keys with `Management`.
