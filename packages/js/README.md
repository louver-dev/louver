# @louver/js

[Louver](../../README.md) flags for JavaScript and TypeScript. For React, use [`@louver/react`](../react/README.md). For Effect, use [`@louver/effect`](../effect/README.md).

Louver is not on npm yet. In TypeScript, it needs `strict`.

| You want to | Use |
| --- | --- |
| Keep the flags in the database of your app, and change them there | [`createLouver` with `database`](#keep-the-flags-in-your-database) |
| Read the flags of a Louver server in a service | [`createLouver` with `url`](#read-the-flags-of-a-server) |
| Read flags in a browser | [`createClient`](#read-flags-in-a-browser) |

## Keep the flags in your database

You write two functions: `load` returns the saved flags, and `save` stores them. Louver opens no connection and creates no tables. One row is enough, in any database that can check a version and store in one step.

This example uses the SQLite of Node.js. There is also one for [PostgreSQL](#postgresql) and one for [MongoDB](#mongodb).

```ts
// database.ts
import { DatabaseSync } from "node:sqlite";

import type { FlagDatabase } from "@louver/js";

const sqlite = new DatabaseSync("app.db", { timeout: 5000 });

sqlite.exec(
  "create table if not exists flags (id integer primary key, version integer not null, saved text not null)"
);

export const database: FlagDatabase = {
  load: async () => {
    const row = sqlite.prepare("select saved from flags where id = 1").get();

    return row && JSON.parse(String(row["saved"]));
  },
  save: async (next) => {
    const { changes } = sqlite
      .prepare(
        `insert into flags (id, version, saved) values (1, ?, ?)
        on conflict (id) do update set version = excluded.version, saved = excluded.saved
        where version = excluded.version - 1`
      )
      .run(next.version, JSON.stringify(next));

    return changes === 1;
  },
};
```

`save` stores the flags only if nobody else was faster, and returns whether it did. On `false`, Louver loads the flags again and repeats the change. So several servers can change the flags at the same time. Without the last line of the SQL, changes of other people get lost.

Define your flags in a second file:

```ts
// flags.ts
import { Flag, createLouver } from "@louver/js";

import { database } from "./database.ts";

export const newCheckout = Flag.boolean("new-checkout");

export const louver = createLouver({ database });
```

Now read a flag and turn it on:

```ts
// main.ts
import { louver, newCheckout } from "./flags.ts";

const user = { key: "4711", plan: "pro" };

await louver.get(newCheckout, { user }); // false, because nobody turned it on yet

const editor = louver.as({ id: "17", role: "editor" });

await editor.turnOn(newCheckout, { where: { plan: ["pro"] } });

await louver.get(newCheckout, { user }); // true
```

`where` turns the flag on for a group: here for all users with the plan `pro`, also for those who come later. `plan` is an attribute of your users. You choose their names and values, and pass them to `get`.

`key` is an id of the user that never changes. Louver uses it for `percent` and for `users`, which names single people. Do not take an email as the key, because Louver saves the keys in `users` with the flags.

If `load` fails, `get` does not: you get the last value, or the default value of the flag, and the console shows a warning. It has the name and the code of the error, but not its message, because that can contain data of your users. To see the whole error, pass `onError`.

`get` answers from memory, and loads the flags again in the background if they are older than 5 seconds. It only waits for the first flags, for at most 5 seconds, and after a pause of more than a minute, for at most one second.

Call `createLouver` once when your app starts. If you have several environments, such as staging and production, give each one its own database, or its own row with another `id` in `load` and `save`.

### PostgreSQL

Only `database.ts` is different. This example uses [`pg`](https://node-postgres.com), and `@types/pg` for TypeScript. Create the table once, for example in a migration:

```sql
create table flags (id integer primary key, version integer not null, saved json not null);
```

```ts
// database.ts
import type { FlagDatabase } from "@louver/js";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env["DATABASE_URL"] });

pool.on("error", (error) => {
  console.error(error.message);
});

export const database: FlagDatabase = {
  load: async () => {
    const { rows } = await pool.query("select saved from flags where id = 1");

    return rows[0]?.saved;
  },
  save: async (next) => {
    const { rowCount } = await pool.query(
      `insert into flags (id, version, saved) values (1, $1, $2)
      on conflict (id) do update set version = excluded.version, saved = excluded.saved
      where flags.version = excluded.version - 1`,
      [next.version, next]
    );

    return rowCount === 1;
  },
};
```

The pool opens a new connection when it loses one. Without the listener for `error`, Node.js would end your app then.

Use the address of the main database, and not of a copy for reading. The database needs the isolation level `read committed`, which is the default.

### MongoDB

Only `database.ts` is different. This example uses [`mongodb`](https://www.mongodb.com/docs/drivers/node/current/). One document holds the flags:

```ts
// database.ts
import type { FlagDatabase } from "@louver/js";
import { MongoClient, MongoServerError } from "mongodb";

const client = new MongoClient(process.env["DATABASE_URL"] ?? "");

const documents = client
  .db()
  .collection<{ _id: number; version: number; saved: string }>("flags", {
    readConcern: "majority",
    readPreference: "primary",
    writeConcern: { w: "majority" },
  });

const duplicateKey = 11_000;

export const database: FlagDatabase = {
  load: async () => {
    const document = await documents.findOne({ _id: 1 });

    return document && JSON.parse(document.saved);
  },
  save: async (next) => {
    try {
      await documents.updateOne(
        { _id: 1, version: next.version - 1 },
        { $set: { version: next.version, saved: JSON.stringify(next) } },
        { upsert: true }
      );

      return true;
    } catch (error) {
      if (error instanceof MongoServerError && error.code === duplicateKey) {
        return false;
      }

      throw error;
    }
  },
};
```

If somebody else was faster, no document has the previous version. MongoDB then tries to add a second one with the same `_id`, and refuses it. Keep `saved` as a text, because MongoDB gives some characters in names a meaning of its own.

The address in `DATABASE_URL` needs the name of the database, such as `mongodb://localhost:27017/app`. Without it, MongoDB uses the name `test`.

With the options of the collection, a stored change stays when another MongoDB server takes over. They also apply if the address in `DATABASE_URL` says something else.

While another server takes over, `load` can still read the flags from before for a few seconds. If you have a replica set, `readConcern: "linearizable"` prevents this, but each `load` takes a little longer. A single MongoDB server refuses that option.

The client keeps Node running. In a script that has to end, export `client` too, and call `client.close()` at the end.

### Change flags

`as` takes the id of a person and the role. Your app checks who it is. A `viewer` can only call `read`. An `editor` also changes flags and segments. An `admin` can do everything.

| Call | What it does |
| --- | --- |
| `turnOn(flag, options)` | Turns a flag on for everyone, or for the users in `options` |
| `turnOff(flag)` | Turns it off for everyone |
| `serve(flag, value, options)` | Like `turnOn`, for [flags with other values](#use-flags-with-other-values) |
| `changeFlag(flag, edit)` | Changes the name, the tags, the values, the rules, and whether browsers can read the flag |
| `deleteFlag(flag)` | Deletes a flag. Your app gets the default value again |
| `changeSegment(key, edit)`, `deleteSegment(key)` | Change a group that the rules of several flags can use |
| `createSdkKey(key)`, `deleteSdkKey(id)` | Manage the keys for browsers and other services. Only for an `admin` |
| `deleteUser(key)` | Removes the [key of a user](#delete-a-user) from the flags and segments. Only for an `admin` |
| `read()` | Returns all flags, for a page of your app that shows them |

When the promise of a call resolves, your database has the change.

Start with a group, and name single people only for an exception, such as a tester who has another plan:

```ts
await editor.turnOn(newCheckout, { where: { plan: ["pro", "team"] } }); // users with one of these plans
await editor.turnOn(newCheckout, {
  where: { plan: ["pro", "team"] },
  percent: 20,
}); // 20 percent of them
await editor.turnOn(newCheckout, {
  where: { plan: ["pro", "team"] },
  users: ["4711"],
}); // all of them, and this tester
await editor.turnOn(newCheckout, { percent: 20 }); // 20 percent of all users
await editor.turnOn(newCheckout); // everyone
```

Each call of `turnOn`, or of `serve` with the same value, replaces the one before it.

A new user with the plan `pro` belongs to the group at once. A list of keys does not grow by itself, so you have to change it for each new user.

If you raise `percent` and keep the other options, the users who have the flag keep it. If several flags need the same group, save it once with `changeSegment`.

A change can fail. These errors are in `@louver/js/errors`:

| Error | Reason |
| --- | --- |
| `ForbiddenError` | The role is too low |
| `InvalidChangeError` | The change does not fit. `problems` says where |
| `RulesWouldBeLostError` | `turnOn` or `serve` would delete rules from `changeFlag`, or users and rules that get another value. Pass `replace: true` to delete them |
| `NeverSavedError` | `save` returned `false` again and again |
| `DamagedFlagsError` | `load` returned something that Louver cannot read |

You also get the errors of your own `load` and `save`.

If you want a history, store the second argument of `save` in a table of your own: `save(next, change)`. It has the id of the person, the time, and what changed. Write it in the same transaction as the flags, and only if `save` returns `true`.

### Serve browsers and other services

1. Pass each request whose path starts with `/louver/sdk/` to `louver.handler`. It takes a `Request` and returns a promise of a `Response`:

   - Hono: `app.all("/louver/sdk/*", ({ req }) => louver.handler(req.raw))`
   - Next.js: export `louver.handler` as `GET`, `POST` and `OPTIONS` in `app/louver/sdk/[...path]/route.ts`
   - `createServer` of Node.js: use an adapter from `Request` to `Response`. It has to cancel the body of the response when the client leaves

2. Create a key. Do this once, for example in a script, and copy the key, because nobody can read it later:

   ```ts
   const admin = louver.as({ id: "1", role: "admin" });

   console.log(await admin.createSdkKey({ kind: "client", name: "Web" }));
   ```

3. Let browsers read the flag:

   ```ts
   await editor.changeFlag(newCheckout, (flag) => ({
     ...flag,
     clientSide: true,
   }));
   ```

4. Pass the key and the address of your app to [`createClient`](#read-flags-in-a-browser), or to [`@louver/react`](../react/README.md). If your app has a path before `/louver/sdk/`, such as `/api`, add it to the address.

A key of the kind `client` is public, and reads only the values of flags with `clientSide: true`. A key of the kind `server` reads all rules, so keep it secret.

### Delete a user

`deleteUser` removes a key from the `users` of each flag, from the segments, and from the rules about the key. Rules about other attributes can have the same text, for example with `where: { userId: "4712" }`. Louver cannot know if they mean this user, so it leaves them, and returns the flag or segment and the attribute of each one:

```ts
const admin = louver.as({ id: "1", role: "admin" });

const found = await admin.deleteUser("4712");
```

If an attribute holds the user's own key, name it: `admin.deleteUser("4712", { attributes: ["userId"] })`. Louver then removes the key from those rules too, and deletes a rule that only matched this user. Check what the call still returns, for example a rule with `contains`, and change it with `changeFlag`. Never name an attribute such as `managerId`. Its rules are about other users, and they would get another value.

### Describe your users

Add a description in `flags.ts`. TypeScript then reports a wrong attribute or value that you write in `get` and `where`:

```ts
export const louver = createLouver({
  database,
  user: { plan: ["free", "pro"], country: "text", seats: "number" },
});
```

```ts
await louver.get(newCheckout, { user: { key: "4711", plan: "pr0" } });
// TypeScript reports "pr0", because no user has this plan.
```

If your app also has teams or devices, write `contexts: { user: { … }, team: { … } }` instead of `user`.

If your flags come from a Louver server, the app also sends this description to it: the name of each attribute, its type, and all texts of a list. The dashboard then offers these attributes and values for rules, and marks a rule with another one. Louver keeps it for the project until no app sent it for 30 days. So write no names, emails or keys of users in it. This app never sends the users themselves. What no app describes, a person can enter in the settings of the project.

### Cloudflare Workers

Workers stop all work after the answer, also a load of the flags. Pass `waitUntil`, and use a `compatibility_date` of 2024-10-14 or later:

```ts
import { waitUntil } from "cloudflare:workers";

const louver = createLouver({ database, waitUntil });
```

Wait for each change before you answer. `waitUntil` is only for loads.

## Read the flags of a server

A service can read the flags of a Louver server, or of another app that [serves its flags](#serve-browsers-and-other-services). It needs an SDK key of the kind `server`, from the dashboard or from `createSdkKey({ kind: "server", name: "Mail" })`:

```ts
import { Flag, createLouver } from "@louver/js";

const newCheckout = Flag.boolean("new-checkout");

const louver = createLouver({
  url: "https://louver.example.com",
  sdkKey: "louver_server_…",
});

await louver.get(newCheckout, { user: { key: "4711" } });
```

The first `get` opens a connection, and the changes arrive over it. If the connection is lost, the flags keep their last values. Call `louver.close()` before the process ends. To change flags, use the dashboard of the server, or the app that has the database.

Do not use this on Cloudflare Workers, because they end the connection after the answer. Read the flags from your `database` there.

## Read flags in a browser

You need an SDK key of the kind `client`, and the address of a Louver server, or of an app that [serves browsers](#serve-browsers-and-other-services). This key is public. Never pass a key of the kind `server` to `createClient`, because it is secret.

```ts
// browser.ts
import { Flag, createClient } from "@louver/js";

const newCheckout = Flag.boolean("new-checkout");

const client = createClient({
  context: { user: { key: "4711", plan: "pro" } },
  sdkKey: "louver_client_…",
  url: "http://localhost:3000",
});

await client.ready;
console.log(client.get(newCheckout));

client.subscribe(newCheckout, (isOn) => {
  console.log("changed to", isOn);
});
```

Do not import the file with `createLouver` in the browser, because it opens the database. If both sides need a flag, define it in a file of its own.

If you always get `false`, make sure that the flag is on for this user, and that browsers can read it. In the dashboard of a Louver server, edit the flag and check "Also for browsers and mobile apps". If your own app serves the flags, set `clientSide: true` with `changeFlag`.

| Call | What it does |
| --- | --- |
| `await client.ready` | Waits for the first flags, for at most 5 seconds |
| `client.get(flag)` | Returns the current value |
| `client.subscribe(flag, listener)` | Calls the listener after each change, and returns a function that stops it |
| `await client.identify(context)` | Loads the flags of another user, for example after a login |
| `client.close()` | Closes the connection |

Until the first flags arrive, you get the values of `initial`, or the default values. If the connection is lost, you keep the last values, and the console shows a warning. The client connects again by itself, usually within a second after the browser is online again. It stops only when Louver rejects the SDK key or the context. To handle the error yourself, pass `onError`. If the same error comes back at each new attempt, Louver calls `onError` only once, until new flags arrive.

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

For other types, pass a [Standard Schema](https://standardschema.dev), for example from Zod or Valibot, to `Flag.make`. The schema must validate synchronously. If a value does not match, you get the default value.

A flag has at most 50 values. A flag that already has more keeps them, but gets no more.

If there is no room for a new value, `serve` removes the oldest values that nothing uses. It removes only values with an id that it can give itself: the value, such as `blue` for `"blue"`, `on` and `off` for `true` and `false`, or `value-` and a number. Such a number can stand for another value later. To keep a value that nothing uses, give it another id with `changeFlag`, such as `winter` for `"blue"`.

## Show the correct values immediately

Your server can send the values with the page:

1. On the server, put the result of `await louver.forClient({ user })` into the page. It has only the flags with `clientSide: true`. With [`@louver/effect`](../effect/README.md#show-the-correct-values-immediately), use `forClient` of your service.
2. In the browser, pass it to `createClient` as `initial`.

## Good to know

- A hidden browser tab gets no changes, not even when a flag is turned off: it disconnects two seconds after a person leaves it, and loads the current flags when they return. The same is true for a picture-in-picture window of that tab.
- Each client in a visible tab keeps one connection open. Over HTTP/1.1, a browser allows six connections to one address, so the seventh visible window waits. Serve the routes over HTTP/2.
