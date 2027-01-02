# @louver/effect

[Louver](../../README.md) flags for [Effect](https://effect.website) apps. Your app keeps the flags in its own database, so you do not need a separate server. It can also [read the flags of a server](#read-the-flags-of-a-server). Without Effect, use [`@louver/js`](../js/README.md).

> [!WARNING]
> Louver is in development and not on npm yet. An update can break your app, so use fixed versions.

## Quick start

You write two effects: `load` returns the saved flags, and `save` stores them. They can use the services of your app, such as its SQL client. Louver opens no connection and creates no tables. One row is enough, in any database that can check a version and store in one step.

This example uses Effect SQL with SQLite. It needs `@louver/effect`, `effect`, `@effect/platform-node` and `@effect/sql-sqlite-node`. There are also examples for [PostgreSQL](#postgresql) and [MongoDB](#mongodb).

```ts
// database.ts
import type * as Louver from "@louver/effect/Louver";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

const Json = Schema.fromJsonString(Schema.Unknown);
const Rows = Schema.Array(Schema.Struct({ saved: Json }));

const load = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql`select saved from flags where id = 1`;
  const [row] = yield* Schema.decodeUnknownEffect(Rows)(rows);

  return row?.saved;
});

const save = Effect.fnUntraced(function* (next: Louver.SavedFlags) {
  const sql = yield* SqlClient.SqlClient;
  const saved = yield* Schema.encodeEffect(Json)(next);

  const stored = yield* sql`
    insert into flags (id, version, saved) values (1, ${next.version}, ${saved})
    on conflict (id) do update set version = excluded.version, saved = excluded.saved
    where flags.version = excluded.version - 1
    returning version`;

  return stored.length === 1;
});

export const database = { load, save };
```

`save` stores the flags only if nobody else was faster, and returns whether it did. On `false`, Louver loads the flags again and repeats the change. So several servers can change the flags at the same time. Without the line `where flags.version = …`, changes of other people get lost.

Your app probably has a layer for its SQL client already. This one also creates the table:

```ts
// client.ts
import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

const createTable = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`create table if not exists flags (id integer primary key, version integer not null, saved text not null)`;
});

export const ClientLive = Layer.effectDiscard(createTable).pipe(
  Layer.provideMerge(SqliteClient.layer({ filename: "app.db" }))
);
```

Define your flags:

```ts
// flags.ts
import * as Flag from "@louver/effect/Flag";
import * as Louver from "@louver/effect/Louver";

import { database } from "./database.ts";

export const newCheckout = Flag.boolean("new-checkout");

export class Flags extends Louver.Service<Flags>()("app/Flags") {
  static readonly live = Flags.layer({ database });
}
```

Now read a flag and turn it on:

```ts
// main.ts
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { ClientLive } from "./client.ts";
import { Flags, newCheckout } from "./flags.ts";

const program = Effect.gen(function* () {
  const flags = yield* Flags;
  const { as } = yield* Flags.Changes;

  const user = { key: "4711", plan: "pro" };

  yield* Effect.log(yield* flags.get(newCheckout, { user })); // false, because nobody turned it on yet

  yield* as({ id: "17", role: "editor" }).turnOn(newCheckout, {
    where: { plan: ["pro"] },
  });

  yield* Effect.log(yield* flags.get(newCheckout, { user })); // true
});

const AppLive = Flags.live.pipe(Layer.provide(ClientLive));

NodeRuntime.runMain(program.pipe(Effect.provide(AppLive)));
```

`where` turns the flag on for a group: here for all users with the plan `pro`, also for those who come later. `plan` is an attribute of your users. You choose their names and values, and pass them to `get`.

`key` is an id of the user that never changes. Louver uses it for `percent` and for `users`, which names single people. Do not take an email as the key, because Louver saves the keys in `users` with the flags.

`get` never fails. If `load` fails, you get the last value, or the default value of the flag, and the log has a warning. It has the name and the code of the error, but not its message, because that can contain data of your users. To see more, log the error of your own `load`, or check what it returns.

`get` answers from memory, and loads the flags again in the background if they are older than 5 seconds. It only waits for the first flags, for at most 5 seconds, and after a pause of more than a minute, for at most one second.

Read a flag before you start a transaction, not in it. If your database has only one connection, such as SQLite, `load` has to wait until the transaction ends. The first `get` of the app then returns the default value after 5 seconds.

Provide the layer once for the whole app. If you have several environments, such as staging and production, make a service for each, with its own row or its own database.

## Use another database

### PostgreSQL

This example uses `@effect/sql-pg`. Create the table once, for example in a migration:

```sql
create table flags (id integer primary key, version integer not null, saved text not null);
```

Only `client.ts` is different from the quick start:

```ts
// client.ts
import * as PgClient from "@effect/sql-pg/PgClient";
import * as Config from "effect/Config";

export const ClientLive = PgClient.layerConfig({
  url: Config.Redacted("DATABASE_URL"),
});
```

Use the address of the main database, and not of a copy for reading. The database needs the isolation level `read committed`, which is the default.

### MongoDB

`client.ts` and `database.ts` are different from the quick start. This example uses [`mongodb`](https://www.mongodb.com/docs/drivers/node/current/), with a service for its client:

```ts
// client.ts
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import { MongoClient } from "mongodb";

export class Client extends Context.Service<Client, MongoClient>()(
  "app/Client"
) {}

export const ClientLive = Layer.effect(
  Client,
  Effect.acquireRelease(
    Effect.map(
      Config.Redacted("DATABASE_URL"),
      (url) => new MongoClient(Redacted.value(url))
    ),
    (client) => Effect.promise(() => client.close())
  )
);
```

One document holds the flags:

```ts
// database.ts
import type * as Louver from "@louver/effect/Louver";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { MongoServerError } from "mongodb";

import { Client } from "./client.ts";

const Json = Schema.fromJsonString(Schema.Unknown);

const documents = Effect.map(Client, (client) =>
  client
    .db()
    .collection<{ _id: number; version: number; saved: string }>("flags", {
      readConcern: "majority",
      readPreference: "primary",
      writeConcern: { w: "majority" },
    })
);

const load = Effect.gen(function* () {
  const flags = yield* documents;
  const document = yield* Effect.tryPromise(() => flags.findOne({ _id: 1 }));

  return document && (yield* Schema.decodeEffect(Json)(document.saved));
});

const duplicateKey = 11_000;

const isDuplicate = (error: unknown) =>
  error instanceof MongoServerError && error.code === duplicateKey;

const save = Effect.fnUntraced(function* (next: Louver.SavedFlags) {
  const flags = yield* documents;
  const saved = yield* Schema.encodeEffect(Json)(next);

  return yield* Effect.tryPromise({
    try: () =>
      flags.updateOne(
        { _id: 1, version: next.version - 1 },
        { $set: { version: next.version, saved } },
        { upsert: true }
      ),
    catch: (error) => error,
  }).pipe(
    Effect.as(true),
    Effect.catchIf(isDuplicate, () => Effect.succeed(false))
  );
});

export const database = { load, save };
```

If somebody else was faster, no document has the previous version. MongoDB then tries to add a second one with the same `_id`, and refuses it. Keep `saved` as a text, because MongoDB gives some characters in names a meaning of its own.

The address in `DATABASE_URL` needs the name of the database, such as `mongodb://localhost:27017/app`. Without it, MongoDB uses the name `test`.

With the options of the collection, a stored change stays when another MongoDB server takes over. They also apply if the address in `DATABASE_URL` says something else.

While another server takes over, `load` can still read the flags from before for a few seconds. If you have a replica set, `readConcern: "linearizable"` prevents this, but each `load` takes a little longer. A single MongoDB server refuses that option.

## Name the user once

In a web server, set the user for the whole request, for example in a middleware. `get`, `changes` and `forClient` use it if you do not name another one:

```ts
const handle = Effect.gen(function* () {
  const { get } = yield* Flags;

  return (yield* get(newCheckout)) ? "new checkout" : "old checkout";
});

const forRequest = (userId: string) =>
  handle.pipe(Flags.withContext({ user: { key: userId } }));
```

A stream from `changes` reads the user when it runs. The body of a response runs after the middleware, so pass the user to `changes` there.

## React to changes

`changes` is a stream with the value of a flag, and then each new value:

```ts
import * as Stream from "effect/Stream";

const program = Effect.gen(function* () {
  const { changes } = yield* Flags;

  yield* changes(newCheckout, { user: { key: "4711" } }).pipe(
    Stream.runForEach((isOn) => Effect.log(`new checkout: ${isOn}`))
  );
});
```

Changes of the same process arrive at once. While somebody runs a stream, Louver loads the flags every 5 seconds, so changes of other processes arrive too. All streams share these loads. If your code is slower than the changes, it gets only the newest value.

## Change flags

`Flags.Changes` is a service of its own, so the type of each effect shows if it can change flags. `as` takes the id of a person and the role. Your app checks who it is. A `viewer` can only use `read`. An `editor` also changes flags and segments. An `admin` can do everything.

| Effect | What it does |
| --- | --- |
| `turnOn(flag, options)` | Turns a flag on for everyone, or for the users in `options` |
| `turnOff(flag)` | Turns it off for everyone |
| `serve(flag, value, options)` | Like `turnOn`, for [flags with other values](#use-flags-with-other-values) |
| `changeFlag(flag, edit)` | Changes the name, the tags, the values, the rules, and whether browsers can read the flag |
| `deleteFlag(flag)` | Deletes a flag. Your app gets the default value again |
| `changeSegment(key, edit)`, `deleteSegment(key)` | Change a group that the rules of several flags can use |
| `createSdkKey(key)`, `deleteSdkKey(id)` | Manage the keys for browsers and other services. Only for an `admin` |
| `deleteUser(key)` | Removes the key of a user from the flags and segments. Only for an `admin`. It works [as in `@louver/js`](../js/README.md#delete-a-user) |
| `read` | Returns all flags, for a page of your app that shows them |

When one of these effects ends without an error, your database has the change.

Start with a group, and name single people only for an exception, such as a tester who has another plan:

```ts
const program = Effect.gen(function* () {
  const { as } = yield* Flags.Changes;
  const editor = as({ id: "17", role: "editor" });

  yield* editor.turnOn(newCheckout, { where: { plan: ["pro", "team"] } }); // users with one of these plans
  yield* editor.turnOn(newCheckout, {
    where: { plan: ["pro", "team"] },
    percent: 20,
  }); // 20 percent of them
  yield* editor.turnOn(newCheckout, {
    where: { plan: ["pro", "team"] },
    users: ["4711"],
  }); // all of them, and this tester
  yield* editor.turnOn(newCheckout, { percent: 20 }); // 20 percent of all users
  yield* editor.turnOn(newCheckout); // everyone
});
```

Each `turnOn`, or `serve` with the same value, replaces the one before it.

A new user with the plan `pro` belongs to the group at once. A list of keys does not grow by itself, so you have to change it for each new user.

If you raise `percent` and keep the other options, the users who have the flag keep it. If several flags need the same group, save it once with `changeSegment`.

Do not change a flag inside a transaction of your app either. If the transaction is undone, Louver does not know that.

If you want a history, store the second argument of `save` in a table of your own: `save(next, change)`. It has the id of the person, the time, and what changed. Write it in the same transaction as the flags, and only if `save` returns `true`.

## Serve browsers and other services

1. Add `LouverHttp.flagRoutes` to the routes of your app. Its addresses start with `/louver/sdk/`:

   ```ts
   // server.ts
   import { createServer } from "node:http";

   import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
   import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
   import * as LouverHttp from "@louver/effect/LouverHttp";
   import * as HttpRouter from "effect/http/HttpRouter";
   import * as HttpServerResponse from "effect/http/HttpServerResponse";
   import * as Layer from "effect/Layer";

   import { ClientLive } from "./client.ts";
   import { Flags } from "./flags.ts";

   const Routes = Layer.mergeAll(
     HttpRouter.add("GET", "/", HttpServerResponse.text("my app")),
     LouverHttp.flagRoutes(Flags)
   );

   const ServerLive = HttpRouter.serve(Routes).pipe(
     Layer.provide(Flags.live),
     Layer.provide(ClientLive),
     Layer.provide(NodeHttpServer.layer(createServer, { port: 3000 }))
   );

   NodeRuntime.runMain(Layer.launch(ServerLive));
   ```

2. Create a key. Do this once, for example in a script, and copy the key, because nobody can read it later:

   ```ts
   import * as Redacted from "effect/Redacted";

   const program = Effect.gen(function* () {
     const { as } = yield* Flags.Changes;
     const admin = as({ id: "1", role: "admin" });
     const key = yield* admin.createSdkKey({ kind: "client", name: "Web" });

     yield* Effect.log(Redacted.value(key));
   });
   ```

3. Let browsers read the flag:

   ```ts
   editor.changeFlag(newCheckout, (flag) => ({ ...flag, clientSide: true }));
   ```

4. Pass the key and the address of your app to [`createClient`](../js/README.md#read-flags-in-a-browser) of `@louver/js`, or to [`@louver/react`](../react/README.md).

A key of the kind `client` is public, and reads only the values of flags with `clientSide: true`. A key of the kind `server` reads all rules, so keep it secret. Another service uses it to [read the flags of your app](#read-the-flags-of-a-server).

Each client keeps one connection open. It gets a change at once, or after 5 seconds if another process made it. Limit the requests to these addresses like other public addresses of your app. Every origin can read them, unless a CORS middleware of your app allows only some.

If your app has several services, such as one for each environment, give each a path of its own. The clients have it in their `url`, here `https://example.com/staging`:

```ts
const Routes = Layer.merge(
  LouverHttp.flagRoutes(Flags),
  LouverHttp.flagRoutes(Staging, { prefix: "/staging" })
);
```

When a Node.js server stops, it waits up to 20 seconds for open connections. For a shorter time, set `gracefulShutdownTimeout` in `NodeHttpServer.layer`. The clients connect again by themselves.

`@louver/effect/LouverHttp` uses the HTTP modules of Effect, which are not stable yet. If your app does not use `HttpRouter`, pass each request to `handler` of `Flags.Changes`. It takes a `Request` and returns an effect with the `Response`. The responses end with the layer, so provide it once for the whole app.

## Read the flags of a server

The flags can also come from a Louver server, or from another app that [serves its flags](#serve-browsers-and-other-services). Then your app needs no database for them. Create an SDK key of the kind `server` in its dashboard, or with `createSdkKey`, and pass it with the address:

```ts
import * as Config from "effect/Config";

export class Flags extends Louver.Service<Flags>()("app/Flags") {
  static readonly live = Flags.layer({
    sdkKey: Config.Redacted("LOUVER_KEY"),
    url: "https://louver.example.com",
  });
}
```

`get`, `changes`, `forClient` and `withContext` work in the same way, and changes arrive at once. The layer does not provide `Flags.Changes`, because the flags belong to the server. It fails with a `ConfigError` if the key is not in the configuration. An address or a key that cannot be right is a mistake in the setup, so it stops the app with a `TypeError`, which is not in the types.

The layer starts without an answer of the server. Until it answers, the first `get` takes up to 5 seconds, and you get the default values.

The layer keeps one connection open. If the connection is lost, the flags keep their last values, the log has a warning, and Louver connects again. If the same error comes back at each new attempt, the log has it only once, until new flags arrive. If the server rejects the key, the log says why, and Louver does not try again. Keep the key secret, because it can read all rules with the keys of users in them.

## Handle errors

The compiler shows which errors a change can have. They are in `@louver/effect/LouverError`:

| Error | Reason |
| --- | --- |
| `Forbidden` | The role is too low |
| `InvalidChange` | The change does not fit. `problems` says where |
| `RulesWouldBeLost` | `turnOn` or `serve` would delete rules from `changeFlag`, or users and rules that get another value. Pass `replace: true` to delete them |
| `NeverSaved` | `save` returned `false` again and again |
| `DamagedFlags` | `load` returned JSON that is not what Louver saved |
| `DatabaseFailed` | `load` or `save` failed, did not answer for 30 seconds, or returned something that it must not return. `message` says what happened. If one of them failed, `cause` is its error |

```ts
const turnOn = editor
  .turnOn(newCheckout)
  .pipe(
    Effect.catchTag("Forbidden", ({ needs }) =>
      Effect.logWarning(`You need the role ${needs}`)
    )
  );
```

## Describe your users

Add a description to the service. TypeScript then reports a wrong attribute or value that you write in `get` and `where`:

```ts
export class Flags extends Louver.Service<Flags>()("app/Flags", {
  user: { plan: ["free", "pro"], country: "text", seats: "number" },
}) {}
```

```ts
flags.get(newCheckout, { user: { key: "4711", plan: "pr0" } });
// TypeScript reports "pr0", because no user has this plan.
```

If your app also has teams or devices, write `contexts: { user: { … }, team: { … } }` instead of `user`.

If your flags come from a Louver server, the app also sends this description to it: the name of each attribute, its type, and all texts of a list. The dashboard then offers these attributes and values for rules, and marks a rule with another one. Louver keeps it for the project until no app sent it for 30 days. So write no names, emails or keys of users in it. This app never sends the users themselves. What no app describes, a person can enter in the settings of the project.

## Use flags with other values

```ts
const greeting = Flag.string("greeting", { default: "Hello" });
const pageSize = Flag.number("page-size", { default: 20 });

// "light" | "dark"
const theme = Flag.oneOf("theme", {
  default: "light",
  values: ["light", "dark"],
});
```

For other types, pass a schema to `Flag.make`. It must decode synchronously and without services:

```ts
const limits = Flag.make("limits", {
  default: { seats: 5 },
  schema: Schema.Struct({ seats: Schema.Int }),
});
```

If a value does not match, you get the default value.

A flag has at most 50 values. A flag that already has more keeps them, but gets no more.

If there is no room for a new value, `serve` removes the oldest values that nothing uses. It removes only values with an id that it can give itself: the value, such as `blue` for `"blue"`, `on` and `off` for `true` and `false`, or `value-` and a number. Such a number can stand for another value later. To keep a value that nothing uses, give it another id with `changeFlag`, such as `winter` for `"blue"`.

## Show the correct values immediately

Your server can send the values with the page:

1. Let browsers read the flag. Do this once: `editor.changeFlag(newCheckout, (flag) => ({ ...flag, clientSide: true }))`.
2. On the server, put the result of `yield* flags.forClient({ user })` into the page. It has only the flags with `clientSide: true`.
3. In the browser, pass it as `initial` to `createClient` of [`@louver/js`](../js/README.md#read-flags-in-a-browser), or to [`@louver/react`](../react/README.md).

## Test your app

`layerTest` gives flags fixed values, without a database. All other flags have their default value:

```ts
const canPayFaster = Effect.gen(function* () {
  const { get } = yield* Flags;

  return yield* get(newCheckout, { user: { key: "4711" } });
});

canPayFaster.pipe(Effect.provide(Flags.layerTest([[newCheckout, true]]))); // true
```

`layerTest` does not have `Flags.Changes`. To test code that changes flags, use `layer` with a `load` and a `save` that keep the flags in a variable.

## Cloudflare Workers

Workers end all work after the answer, also a load of the flags. Provide the layer to each request there, not once for the whole Worker. Each request then loads the flags when it reads the first one. Do not use the layer with `url` there, and do not serve browsers from there, because these connections stay open after the request. To serve browsers from a Worker, use `handler` of [`@louver/js`](../js/README.md#serve-browsers-and-other-services).
