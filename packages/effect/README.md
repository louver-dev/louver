# @louver/effect

[Louver](../../README.md) flags for [Effect](https://effect.website) apps. Your app keeps the flags in its own database, so you do not need a separate server. It can also [read the flags of a server](#read-the-flags-of-a-server). Without Effect, use [`@louver/js`](../js/README.md).

This package does not answer requests of browsers yet. For that, use `createLouver` of [`@louver/js`](../js/README.md).

> [!WARNING]
> Louver is in development and not on npm yet. An update can break your app, so use fixed versions.

## Quick start

You write two effects: `load` returns the saved flags, and `save` stores them. They can use the services of your app, such as its SQL client. Louver opens no connection and creates no tables. One row is enough, in any database that can check a version and store in one step.

This example uses Effect SQL. It needs `@louver/effect`, `effect`, `@effect/platform-node` and `@effect/sql-sqlite-node`.

```ts
// flags.ts
import { Flag, Louver } from "@louver/effect";
import type { SavedFlags } from "@louver/effect/database";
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

const save = Effect.fnUntraced(function* (next: SavedFlags) {
  const sql = yield* SqlClient.SqlClient;
  const saved = yield* Schema.encodeEffect(Json)(next);

  const stored = yield* sql`
    insert into flags (id, version, saved) values (1, ${next.version}, ${saved})
    on conflict (id) do update set version = excluded.version, saved = excluded.saved
    where version = excluded.version - 1
    returning version`;

  return stored.length === 1;
});

export const newCheckout = Flag.boolean("new-checkout");

export class Flags extends Louver.Service<Flags>()("app/Flags") {
  static readonly live = Flags.layer({ database: { load, save } });
}
```

`save` stores the flags only if nobody else was faster, and returns whether it did. On `false`, Louver loads the flags again and repeats the change. Without the line `where version = …`, changes of other people get lost.

Now read a flag and turn it on:

```ts
// main.ts
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import { Flags, newCheckout } from "./flags.ts";

const program = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const flags = yield* Flags;
  const { as } = yield* Flags.Changes;

  yield* sql`create table if not exists flags (id integer primary key, version integer not null, saved text not null)`;

  const user = { key: "ada", plan: "pro" };

  yield* Effect.log(yield* flags.get(newCheckout, { user })); // false, because nobody turned it on yet

  yield* as({ id: "17", role: "editor" }).turnOn(newCheckout, {
    users: ["ada"],
  });

  yield* Effect.log(yield* flags.get(newCheckout, { user })); // true
});

const AppLive = Flags.live.pipe(
  Layer.provideMerge(SqliteClient.layer({ filename: "app.db" }))
);

NodeRuntime.runMain(program.pipe(Effect.provide(AppLive)));
```

`key` is an id of the user that never changes. Louver uses it for `users` and `percent`. You can add any other attributes, such as `plan`.

`get` never fails. If `load` fails, you get the last value, or the default value of the flag, and the log has a warning. `get` answers from memory, and loads the flags again in the background if they are older than 5 seconds. It only waits for the first flags, for at most 5 seconds, and after a pause of more than a minute, for at most one second.

Read a flag before you start a transaction, not in it. If your database has only one connection, such as SQLite, `load` has to wait until the transaction ends. The first `get` of the app then returns the default value after 5 seconds.

Provide the layer once for the whole app. If you have several environments, such as staging and production, make a service for each, with its own row or its own database.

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

  yield* changes(newCheckout, { user: { key: "ada" } }).pipe(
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

Each `turnOn`, or `serve` with the same value, replaces the one before it:

```ts
const program = Effect.gen(function* () {
  const { as } = yield* Flags.Changes;
  const editor = as({ id: "17", role: "editor" });

  yield* editor.turnOn(newCheckout); // everyone
  yield* editor.turnOn(newCheckout, { percent: 20 }); // 20 percent of all users
  yield* editor.turnOn(newCheckout, { where: { plan: ["pro", "team"] } }); // users with one of these plans
  yield* editor.turnOn(newCheckout, { users: ["ada", "grace"] }); // only these two
});
```

If you raise `percent` and keep the other options, the users who have the flag keep it.

Do not change a flag inside a transaction of your app either. If the transaction is undone, Louver does not know that.

If you want a history, store the second argument of `save` in a table of your own: `save(next, change)`. It has the id of the person, the time, and what changed. Write it in the same transaction as the flags, and only if `save` returns `true`.

## Read the flags of a server

The flags can also come from a Louver server, or from another app that serves its flags with `handler` of `@louver/js`. Then your app needs no database for them. Create an SDK key of the kind `server` in its dashboard, or with `createSdkKey`, and pass it with the address:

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

The layer keeps one connection open. If the connection is lost, the flags keep their last values, the log has a warning, and Louver connects again. If the server rejects the key, the log says why, and Louver does not try again. Keep the key secret, because it can read all rules with the keys of users in them.

## Handle errors

The compiler shows which errors a change can have. They are in `@louver/effect/errors`:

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
flags.get(newCheckout, { user: { key: "ada", plan: "pr0" } });
// TypeScript reports "pr0", because no user has this plan.
```

If your app also has teams or devices, write `contexts: { user: { … }, team: { … } }` instead of `user`.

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

  return yield* get(newCheckout, { user: { key: "ada" } });
});

canPayFaster.pipe(Effect.provide(Flags.layerTest([[newCheckout, true]]))); // true
```

`layerTest` does not have `Flags.Changes`. To test code that changes flags, use `layer` with a `load` and a `save` that keep the flags in a variable.

## Cloudflare Workers

Workers end all work after the answer, also a load of the flags. Provide the layer to each request there, not once for the whole Worker. Each request then loads the flags when it reads the first one. Do not use the layer with `url` there.
