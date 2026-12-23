# louver

Feature flags for [Effect](https://effect.website) apps. Your code reads a flag from the `Flags` service. A layer decides where the rules of the flags come from.

- `louver/embedded` reads them from the database of your app. You run no extra server.
- `Flags.layerRemote` loads them from another app that runs Louver.
- `Flags.layerTest` has fixed values for tests.

The code that reads flags is the same in all three cases. The packages are not on npm yet.

## Run Louver in your app

This example uses SQLite on Node, so it needs `louver`, `effect`, `@effect/platform-node`, and `@effect/sql-sqlite-node`.

1. Define the flags. The default is what your app gets until Louver answers.

   ```ts
   // src/flags.ts
   import { Flag } from "louver";

   export const newCheckout = Flag.boolean("new-checkout", { default: false });
   ```

2. Build the layers. The first start creates the tables, the project, and the environment.

   ```ts
   // src/louver.ts
   import { Layer } from "effect";
   import * as Embedded from "louver/embedded";
   import { Management } from "louver/management";
   import * as Sqlite from "louver/sqlite/node";

   export const shop = { environment: "production", project: "shop" };

   export const LouverLive = Embedded.layer(shop).pipe(
     Layer.provideMerge(Management.layer),
     Layer.provideMerge(Sqlite.layerFromFile("louver.db"))
   );
   ```

3. Read a flag. `FlagContext` says who asks. Set it once per request.

   ```ts
   // src/server.ts
   import { createServer } from "node:http";

   import { NodeHttpServer, NodeRuntime } from "@effect/platform-node";
   import { Effect, Layer } from "effect";
   import {
     HttpRouter,
     HttpServerRequest,
     HttpServerResponse,
   } from "effect/http";
   import { FlagContext, Flags } from "louver";
   import * as Embedded from "louver/embedded";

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

`Embedded.routes` is optional. Browsers and other services load their flags from these routes. Every browser tab keeps a connection open, so put a proxy with HTTP/2 in front. Over HTTP/1.1, a browser stops at six tabs.

`flags.changes(flag)` is a stream of the current value and each different one after it.

## Create and change flags

`Management` changes projects, environments, flags, and SDK keys. It allows everything, so your app decides who may call it.

This script creates a flag and turns it on for 10 percent of the users. The user `ada` always gets it.

```ts
// scripts/start-rollout.ts
import { NodeRuntime } from "@effect/platform-node";
import { Effect } from "effect";
import { Management } from "louver/management";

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

The weights add up to 100,000. If somebody else saved the config in the meantime, `saveConfig` fails with `RevisionConflict` and changes nothing.

Running apps get a change without a restart. On SQLite, a change from another process can take up to 30 seconds. On Postgres, every process hears about it at once.

If your app has its own roles, provide `Access` when you call it. A `viewer` reads, an `editor` also changes flags, and an `admin` may do everything in the project. A call that needs a higher role fails with `Forbidden`.

```ts
// src/delete-flag.ts
import { Effect, Schema } from "effect";
import { FlagId, ProjectId } from "louver/id";
import { Access, Actor, Management } from "louver/management";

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
    Effect.provideService(Actor, userId),
    Effect.provideService(Access, {
      roles: Effect.succeed(new Map([[ref.projectId, "editor" as const]])),
    })
  );
});
```

`louver/id` and `louver/text` have the schemas of what `Management` takes.

To record who changed what, provide `auditLayer` from `louver/management` to `Management.layer`, and set `Actor` when you call it.

## Read flags from another service

An app with `Embedded.routes` serves the rules to other services. Each service needs a key of the environment.

```ts
// scripts/create-key.ts
import { NodeRuntime } from "@effect/platform-node";
import { Console, Effect, Redacted } from "effect";
import { Management } from "louver/management";
import { Name } from "louver/text";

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

This is the only time that you can read the key. The database keeps its hash.

The other service swaps the layer:

```ts
// src/other-service.ts
import { NodeRuntime } from "@effect/platform-node";
import { Config, Effect, Layer, Stream } from "effect";
import { FlagContext, Flags } from "louver";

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

The service evaluates flags in its own process, so reading one costs no request. It keeps its values while the connection is down.

A key of kind `client` is for browsers. It gives out values instead of rules, and only of flags with `clientSide`. Read them with `@louver/client` or `@louver/react`.

## Set flags in tests

```ts
// test/checkout.test.ts
import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { Flags } from "louver";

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
| `louver/sqlite/node` | SQLite in Node | `@effect/sql-sqlite-node` |
| `louver/sqlite/bun` | SQLite in Bun | `@effect/sql-sqlite-bun` |
| `louver/sqlite/durable-object` | Cloudflare Durable Object | `@effect/sql-sqlite-do` |
| `louver/postgres` | Postgres | `@effect/sql-pg` |

`layerFromFile` and `layerFromUrl` open their own connection. If your app already has an Effect SQL client, provide it to `layer` instead. The names of all tables start with `louver_`.

On SQLite, Louver turns on `PRAGMA foreign_keys` for its connection. If your app deletes rows that others still point to, give Louver its own connection with `layerFromFile`.

If several processes serve flags, use Postgres. Processes that share a SQLite file can be 30 seconds apart.

## Restore a backup

On Postgres, restore the backup in one transaction, for example with `pg_restore --single-transaction`. Otherwise an app can read a database without its keys and stop. Running apps follow the restored flags within 30 seconds.

On SQLite, stop the app before you replace the file.
