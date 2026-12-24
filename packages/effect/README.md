# @louver/effect

Feature flags for [Effect](https://effect.website) apps. Your code reads a flag from the `Flags` service. The layer that you provide sets the source of the flags:

- `@louver/effect/embedded` reads them from the database of your app. You do not run a separate server.
- `Flags.layerRemote` loads them from another app that runs Louver.
- `Flags.layerTest` returns fixed values in tests.

The code that reads a flag is the same for all three layers. Louver is not on npm yet.

> [!WARNING]
> This package uses parts of Effect that are marked as unstable and a release candidate of Drizzle. An update can break your app, so use a fixed version of `effect` and of this package.

## Run Louver in your app

This example uses SQLite on Node. It needs `@louver/effect`, `effect`, `@effect/platform-node`, and `@effect/sql-sqlite-node`.

1. Define the flags. Your app gets the default value until Louver loads the flag.

   ```ts
   // src/flags.ts
   import { Flag } from "@louver/effect";

   export const newCheckout = Flag.boolean("new-checkout", { default: false });
   ```

2. Create the layers. On the first start, Louver creates the tables, the project, and the environment.

   ```ts
   // src/louver.ts

   import * as Embedded from "@louver/effect/embedded";
   import { Management } from "@louver/effect/management";
   import * as Sqlite from "@louver/effect/sqlite/node";
   import * as Layer from "effect/Layer";

   export const shop = { environment: "production", project: "shop" };

   export const LouverLive = Embedded.layer(shop).pipe(
     Layer.provideMerge(Management.layer),
     Layer.provideMerge(Sqlite.layerFromFile("louver.db"))
   );
   ```

3. Read a flag. Louver evaluates it for the user in `FlagContext`. Provide `FlagContext` once per request.

   ```ts
   // src/server.ts
   import { createServer } from "node:http";

   import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
   import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
   import { FlagContext, Flags } from "@louver/effect";
   import * as Embedded from "@louver/effect/embedded";
   import * as Effect from "effect/Effect";
   import * as HttpRouter from "effect/http/HttpRouter";
   import * as HttpServerRequest from "effect/http/HttpServerRequest";
   import * as HttpServerResponse from "effect/http/HttpServerResponse";
   import * as Layer from "effect/Layer";

   import { newCheckout } from "./flags.ts";
   import { LouverLive } from "./louver.ts";

   const checkout = HttpRouter.add(
     "GET",
     "/checkout",
     Effect.gen(function* () {
       const { headers } = yield* HttpServerRequest.HttpServerRequest;
       const flags = yield* Flags;

       const isNew = yield* flags.get(newCheckout).pipe(
         Effect.provideService(FlagContext, {
           user: { key: headers["x-user"] ?? "guest" },
         })
       );

       return HttpServerResponse.text(isNew ? "new checkout" : "old checkout");
     })
   );

   const Server = HttpRouter.serve(Layer.merge(checkout, Embedded.routes)).pipe(
     Layer.provide(LouverLive),
     Layer.provide(NodeHttpServer.layer(createServer, { port: 3000 }))
   );

   NodeRuntime.runMain(Layer.launch(Server));
   ```

Add `Embedded.routes` if browsers or other services read flags from this app. Each browser tab keeps one connection to these routes open. Over HTTP/1.1, a browser opens at most six connections to one address, so serve the routes over HTTP/2.

To react to changes, use `flags.changes(flag)`. This stream emits the current value and then each new value.

## Flags with other values

The type of a flag comes from its definition, so you do not write it yourself:

```ts
import { Flag } from "@louver/effect";
import * as Schema from "effect/Schema";

export const greeting = Flag.string("greeting", { default: "Hello" });
export const pageSize = Flag.number("page-size", { default: 20 });

// "light" | "dark"
export const theme = Flag.oneOf("theme", {
  default: "light",
  values: ["light", "dark"],
});

// { readonly text: string } | null
export const banner = Flag.make("banner", {
  default: null,
  schema: Schema.NullOr(Schema.Struct({ text: Schema.String })),
});
```

If a value is not in the list or does not match the schema, the flag has its default value. The schema must decode synchronously.

## Create and change flags

Use `Management` to change projects, environments, flags, and SDK keys. By default, it allows every call. Make sure that only authorized users can reach the code that calls it.

This script creates a flag and turns it on for 10 percent of the users. The user `ada` always gets the value `true`.

```ts
// scripts/start-rollout.ts
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { Management } from "@louver/effect/management";
import * as Effect from "effect/Effect";

import { newCheckout } from "../src/flags.ts";
import { LouverLive, shop } from "../src/louver.ts";

const startRollout = Effect.gen(function* () {
  const { createBooleanFlag, environmentByKey, flags } = yield* Management;
  const environment = yield* environmentByKey(shop);

  const { id: flagId } = yield* createBooleanFlag({
    clientSide: true,
    key: newCheckout.key,
    projectId: environment.projectId,
  });

  const ref = { ...environment, flagId };
  const { config, revision } = yield* flags.getConfig(ref);

  yield* flags.saveConfig({
    ...ref,
    config: {
      ...config,
      fallthrough: {
        kind: "user",
        split: [
          { variant: "on", weight: 10_000 },
          { variant: "off", weight: 90_000 },
        ],
        type: "rollout",
      },
      on: true,
      targets: [{ keys: ["ada"], kind: "user", variant: "on" }],
    },
    expectedRevision: revision,
  });
});

NodeRuntime.runMain(startRollout.pipe(Effect.provide(LouverLive)));
```

The weights must add up to 100,000. If another user saved the configuration after you read it, `saveConfig` fails with `RevisionConflict` and saves nothing.

Running apps get a change without a restart. On Postgres, all processes get it immediately. On SQLite, a change from another process can take up to 30 seconds.

### Limit access by role

If your app has its own roles, run each call with `actAs`. It needs the id of the user and the role of the user in each project:

- `viewer` reads.
- `editor` also changes flags.
- `admin` can do everything in the project.

If a call needs a higher role, it fails with `Forbidden`. If the user has no role in a project, the call fails with `ProjectNotFound`.

```ts
// src/delete-flag.ts

import { FlagId, ProjectId } from "@louver/effect/id";
import { actAs, Management } from "@louver/effect/management";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

const decodeRef = Schema.decodeUnknownEffect(
  Schema.Struct({ flagId: FlagId, projectId: ProjectId })
);

/** Deletes a flag for a user who is an editor of its project. */
export const deleteFlag = Effect.fnUntraced(function* (
  body: unknown,
  userId: string
) {
  const { flags } = yield* Management;
  const ref = yield* decodeRef(body);

  yield* flags.delete(ref).pipe(
    actAs({
      id: userId,
      roles: Effect.succeed(new Map([[ref.projectId, "editor" as const]])),
    })
  );
});
```

Use the schemas from `@louver/effect/id` and `@louver/effect/text` to decode ids, keys, names, and descriptions from a request.

### Record changes

To keep an audit log, provide `auditLayer` from `@louver/effect/management` to `Management.layer`. It records the id from `actAs` with each change. If your app has no roles, provide `Actor` with the id of the user instead.

## Read flags from another service

A service can load its flags from an app that serves `Embedded.routes`. The service needs an SDK key for the environment.

```ts
// scripts/create-key.ts
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { Management } from "@louver/effect/management";
import { Name } from "@louver/effect/text";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { LouverLive, shop } from "../src/louver.ts";

const createKey = Effect.gen(function* () {
  const { environmentByKey, sdkKeys } = yield* Management;

  const { secret } = yield* sdkKeys.create({
    ...(yield* environmentByKey(shop)),
    kind: "server",
    name: Name.make("Mail service"),
  });

  yield* Console.log(Redacted.value(secret));
});

NodeRuntime.runMain(createKey.pipe(Effect.provide(LouverLive)));
```

Save the key when you create it. The database stores only a hash, so you cannot read the key again.

In the other service, provide `Flags.layerRemote`:

```ts
// src/other-service.ts
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { FlagContext, Flags } from "@louver/effect";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { newCheckout } from "./flags.ts";

const LouverRemote = Layer.unwrap(
  Effect.map(Config.Redacted("LOUVER_KEY"), (sdkKey) =>
    Flags.layerRemote({ sdkKey, url: "http://localhost:3000" })
  )
);

const program = Effect.gen(function* () {
  const flags = yield* Flags;

  yield* flags
    .changes(newCheckout)
    .pipe(Stream.runForEach((isOn) => Effect.log(`new checkout: ${isOn}`)));
}).pipe(Effect.provideService(FlagContext, { user: { key: "ada" } }));

NodeRuntime.runMain(program.pipe(Effect.provide(LouverRemote)));
```

The service evaluates flags in its own process, so a read does not send a request. If the connection is lost, the flags keep their last values.

For browsers, create a key with the kind `client`. This key is public. It returns values, not rules, and only for flags with `clientSide: true`. In the browser, read the flags with [`@louver/client`](../client/README.md) or [`@louver/react`](../react/README.md).

## Set flags in tests

Provide `Flags.layerTest` with a value for each flag. All other flags have their default value.

```ts
// test/checkout.test.ts
import { assert, it } from "@effect/vitest";
import { Flags } from "@louver/effect";
import * as Effect from "effect/Effect";

import { newCheckout } from "../src/flags.ts";

it.effect("shows the new checkout", () =>
  Effect.gen(function* () {
    const flags = yield* Flags;

    assert.isTrue(yield* flags.get(newCheckout));
  }).pipe(Effect.provide(Flags.layerTest([[newCheckout, true]])))
);
```

## Databases

| Import | Runs on | Also install |
| --- | --- | --- |
| `@louver/effect/sqlite/node` | SQLite in Node | `@effect/sql-sqlite-node` |
| `@louver/effect/sqlite/bun` | SQLite in Bun | `@effect/sql-sqlite-bun` |
| `@louver/effect/sqlite/durable-object` | Cloudflare Durable Object | `@effect/sql-sqlite-do` |
| `@louver/effect/postgres` | Postgres | `@effect/sql-pg` |

`layerFromFile` and `layerFromUrl` open a connection for Louver. If your app already has an Effect SQL client, provide it to `layer` instead. The names of all Louver tables start with `louver_`.

On SQLite, Louver turns on `PRAGMA foreign_keys` for its connection. If your app deletes rows that other rows still reference, use `layerFromFile` to give Louver its own connection.

If more than one process serves flags, use Postgres. Processes that share a SQLite file can differ for up to 30 seconds after a change.

## Restore a backup

On Postgres, restore the backup in one transaction, for example with `pg_restore --single-transaction`. Without a transaction, a connected service can find a database without SDK keys. It then stops its updates until you restart it. Running apps load the restored flags within 30 seconds.

On SQLite, stop the app before you replace the file.
