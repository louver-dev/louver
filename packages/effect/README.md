# @louver/effect

Feature flags for [Effect](https://effect.website) apps. Louver runs inside your app and keeps the flags in your database: SQLite or Postgres. You do not need a separate server.

> [!WARNING]
> Louver is in development and not on npm yet. An update can break your app, so use fixed versions.

## Quick start

This example needs `@louver/effect`, `effect`, `@effect/platform-node`, and `@effect/sql-sqlite-node`.

```ts
// main.ts
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { Flag, Flags } from "@louver/effect";
import * as Louver from "@louver/effect/sqlite/node";
import * as Effect from "effect/Effect";

const newCheckout = Flag.boolean("new-checkout");

const program = Effect.gen(function* () {
  const isNew = yield* Flags.get(newCheckout);

  yield* Effect.log(isNew ? "new checkout" : "old checkout");
}).pipe(Flags.withContext({ user: { key: "ada" } }));

NodeRuntime.runMain(
  program.pipe(Effect.provide(Louver.layer({ file: "louver.db" })))
);
```

The first start creates the file and the tables. A flag is `false` until you turn it on.

## Turn a flag on

```ts
// turn-on.ts
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { Flag } from "@louver/effect";
import { Management } from "@louver/effect/management";
import * as Louver from "@louver/effect/sqlite/node";
import * as Effect from "effect/Effect";

const newCheckout = Flag.boolean("new-checkout");

NodeRuntime.runMain(
  Management.turnOn(newCheckout, { percent: 10, users: ["ada"] }).pipe(
    Effect.provide(Louver.layer({ file: "louver.db" }))
  )
);
```

Now 10 percent of the users get `true`, and `ada` always gets `true`. If the flag does not exist, `turnOn` creates it.

| Call | Who gets `true` |
| --- | --- |
| `Management.turnOn(flag)` | Everyone |
| `Management.turnOn(flag, { percent: 10 })` | 10 percent of the users |
| `Management.turnOn(flag, { users: ["ada"] })` | Only `ada` |
| `Management.turnOn(flag, { percent: 10, users: ["ada"] })` | `ada` and 10 percent of the users |
| `Management.turnOn(flag, { users: [] })` | Nobody |
| `Management.turnOff(flag)` | Nobody |

A percentage below 100 needs a user with a key. Without one, the flag is `false`. `Management.turnOn(flag)` and 100 percent also cover a user without a key. If you raise the percentage, the users in it keep `true`. With an empty list of `users` and no percentage, nobody gets `true`. An option that is `undefined`, for example from a missing setting, is an error.

Each call replaces the last one, so pass `users` again if you still need them. If somebody set rules or exceptions for the flag in another way, for example with `saveConfig`, `turnOn` fails with `RulesWouldBeLost` and changes nothing. Change the flag with `saveConfig`, or pass `replace: true` to delete them.

Running apps get a change without a restart. With SQLite, a change from another process arrives after about a second. To react to a change, use `Flags.changes(flag)`. This stream emits the current value and then each new value.

## Use it in a web server

Set the user once per request with `Flags.withContext`. Provide the Louver layer once for the whole server.

```ts
// server.ts
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { Flag, Flags } from "@louver/effect";
import * as Louver from "@louver/effect/sqlite/node";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";

import { NodeServer } from "./node-server.ts";

const newCheckout = Flag.boolean("new-checkout");

const checkout = HttpRouter.add(
  "GET",
  "/checkout",
  Effect.gen(function* () {
    const { headers } = yield* HttpServerRequest.HttpServerRequest;

    const isNew = yield* Flags.get(newCheckout).pipe(
      Flags.withContext({ user: { key: headers["x-user"] ?? "guest" } })
    );

    return HttpServerResponse.text(isNew ? "new checkout" : "old checkout");
  })
);

const Server = HttpRouter.serve(Layer.merge(checkout, Louver.routes)).pipe(
  Layer.provide(Louver.layer({ file: "louver.db" })),
  Layer.provide(NodeServer)
);

NodeRuntime.runMain(Layer.launch(Server));
```

`NodeServer` is the HTTP server of your Effect app. To create one, use `NodeHttpServer.layer`, as in this [example from Effect](https://github.com/Effect-TS/effect/blob/effect@4.2.3/ai-docs/src/01_effect/06_running/20_layer-launch.ts). The next examples expect port 3000.

`Louver.routes` sends flags to browsers and to other services. If only this app reads flags, leave it out.

## Read flags in a browser

1. Allow browsers to read the flag: `Management.allowBrowsers(newCheckout)`.
2. Create a key: `Management.createSdkKey("client")`. To run this call and print the key, use `create-key.ts` from the [next section](#read-flags-in-another-service), but with `"client"`. A `client` key is public.
3. Pass the key to [`@louver/react`](../react/README.md) or [`@louver/client`](../client/README.md).

Browsers get only the values of these flags for one user. They never get the percentages or the names of other users.

## Read flags in another service

Create a key in the app that serves `Louver.routes`, and save it:

```ts
// create-key.ts
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { Management } from "@louver/effect/management";
import * as Louver from "@louver/effect/sqlite/node";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

NodeRuntime.runMain(
  Management.createSdkKey("server", "Mail service").pipe(
    Effect.flatMap((key) => Console.log(Redacted.value(key))),
    Effect.provide(Louver.layer({ file: "louver.db" }))
  )
);
```

In the other service, use `Flags.layerRemote` in place of `Louver.layer`:

```ts
// mail-service.ts
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { Flag, Flags } from "@louver/effect";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

const newCheckout = Flag.boolean("new-checkout");

const program = Flags.changes(newCheckout).pipe(
  Stream.runForEach((isOn) => Effect.log(`new checkout: ${isOn}`)),
  Flags.withContext({ user: { key: "ada" } })
);

NodeRuntime.runMain(
  program.pipe(
    Effect.provide(
      Flags.layerRemote({
        sdkKey: Config.Redacted("LOUVER_KEY"),
        url: "http://localhost:3000",
      })
    )
  )
);
```

`Flags.get` does not send a request, so you can call it as often as you want. If the connection is lost, the flags keep their last values.

The flags and segments of one environment can have up to about 32 MiB. If they are larger, the service cannot load them when it connects. The flags then keep their last values, or their default values after a start, and the log says what to do.

## Test your code

`Flags.layerTest` returns fixed values. All other flags have their default value.

```ts
// checkout.test.ts
import { assert, it } from "@effect/vitest";
import { Flag, Flags } from "@louver/effect";
import * as Effect from "effect/Effect";

const newCheckout = Flag.boolean("new-checkout");

it.effect("shows the new checkout", () =>
  Effect.gen(function* () {
    assert.isTrue(yield* Flags.get(newCheckout));
  }).pipe(Effect.provide(Flags.layerTest([[newCheckout, true]])))
);
```

## Choose a database

| Import | Database | Also install | Setting |
| --- | --- | --- | --- |
| `@louver/effect/sqlite/node` | SQLite in Node | `@effect/sql-sqlite-node` | `file` |
| `@louver/effect/sqlite/bun` | SQLite in Bun | `@effect/sql-sqlite-bun` | `file` |
| `@louver/effect/sqlite/durable-object` | Cloudflare Durable Object | `@effect/sql-sqlite-do` | `storage` |
| `@louver/effect/postgres` | Postgres | `@effect/sql-pg` | `url` |

For Postgres, pass the address as a `Config`:

```ts
import * as Louver from "@louver/effect/postgres";
import * as Config from "effect/Config";

const LouverLayer = Louver.layer({ url: Config.Redacted("DATABASE_URL") });
```

If your app already has an Effect SQL client, use `Louver.layerFromClient()`. All tables of Louver start with `louver_`.

If you keep your own tables in the same Durable Object, change them with an Effect SQL client too. When a change in Louver fails, a direct call of `storage.sql.exec` that ran in between can be undone.

If more than one process serves your app, use Postgres. Each process then gets a change immediately. With SQLite, another process gets it after about a second. If your own SQLite client sets `disableWAL: true`, it can take up to 30 seconds.

`Louver.layer` also takes these settings:

| Setting | Default | Meaning |
| --- | --- | --- |
| `project` | `"default"` | Separates the flags of apps that share a database |
| `environment` | `"production"` | Separates environments, such as `staging` |
| `audit` | `false` | Records each change in the table `louver_audit_log` |
| `waitAtMost` | `"5 seconds"` | The time that a start waits for the flags |

## Use flags with other values

```ts
import { Flag } from "@louver/effect";
import * as Schema from "effect/Schema";

const greeting = Flag.string("greeting", { default: "Hello" });
const pageSize = Flag.number("page-size", { default: 20 });

// "light" | "dark"
const theme = Flag.oneOf("theme", {
  default: "light",
  values: ["light", "dark"],
});

// { readonly text: string }
const banner = Flag.make("banner", {
  default: { text: "" },
  schema: Schema.Struct({ text: Schema.String }),
});
```

If a stored value does not match, the flag has its default value. The schema must decode synchronously.

`turnOn` works only for boolean flags. For other flags, use the `flags` service of `Management`. A flag has variants, which are its possible values:

```ts
// dark-theme.ts
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { Management } from "@louver/effect/management";
import * as Louver from "@louver/effect/sqlite/node";
import { Description, Key, Name } from "@louver/effect/text";
import * as Effect from "effect/Effect";

const program = Effect.gen(function* () {
  const { environmentByKey, flags } = yield* Management;

  const environment = yield* environmentByKey({
    environment: "production",
    project: "default",
  });

  const { id: flagId } = yield* flags.create({
    clientSide: true,
    defaultVariants: { off: "light", on: "dark" },
    description: Description.make("The colors of the website"),
    key: Key.make("theme"),
    maintainerId: null,
    name: Name.make("Theme"),
    projectId: environment.projectId,
    tags: ["website"],
    variants: [
      { id: "light", value: "light" },
      { id: "dark", value: "dark" },
    ],
  });

  const ref = { ...environment, flagId };
  const { config, revision } = yield* flags.getConfig(ref);

  yield* flags.saveConfig({
    ...ref,
    config: { ...config, on: true },
    expectedRevision: revision,
  });
});

NodeRuntime.runMain(
  program.pipe(Effect.provide(Louver.layer({ file: "louver.db" })))
);
```

If someone saved another configuration after `getConfig`, `saveConfig` fails with `RevisionConflict` and saves nothing.

## Use one group of users in many flags

A segment is a group of users, such as beta testers. You define it once, and the rules of many flags can use it.

```ts
// beta-testers.ts
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { Management } from "@louver/effect/management";
import * as Louver from "@louver/effect/sqlite/node";
import { Description, Key, Name } from "@louver/effect/text";
import * as Effect from "effect/Effect";

const program = Effect.gen(function* () {
  const { environmentByKey, segments } = yield* Management;

  const environment = yield* environmentByKey({
    environment: "production",
    project: "default",
  });

  const { id: segmentId } = yield* segments.create({
    description: Description.make("They try new features first"),
    key: Key.make("beta-testers"),
    name: Name.make("Beta testers"),
    projectId: environment.projectId,
  });

  yield* segments.saveConfig({
    ...environment,
    config: {
      excluded: [],
      included: [{ keys: ["ada", "bob"], kind: "user" }],
      rules: [],
    },
    expectedRevision: 0,
    segmentId,
  });
});

NodeRuntime.runMain(
  program.pipe(Effect.provide(Louver.layer({ file: "louver.db" })))
);
```

To use it, add a rule to the `config` of a flag:

```ts
const betaRule = {
  conditions: [{ negate: false, segment: "beta-testers", type: "segment" }],
  id: "beta",
  serve: { type: "variant", variant: "dark" },
} as const;
```

If you change the segment, all flags that use it change too. Each environment has its own members. If a flag still uses a segment, `segments.delete` fails with `SegmentInUse`.

## Find out why a user gets a value

```ts
const explain = Effect.gen(function* () {
  const { flags } = yield* Management;

  const { reason, value } = yield* flags.evaluate({
    ...ref,
    context: { user: { key: "ada" } },
  });

  yield* Effect.log(value, reason);
});
```

`ref` has the ids `projectId`, `environmentId`, and `flagId`, as in `dark-theme.ts`. `reason.type` is one of these:

| Reason | Meaning |
| --- | --- |
| `off` | The flag is off |
| `target` | The flag names this user |
| `rule` | A rule matches. `reason.rule` is its id |
| `fallthrough` | No target and no rule decides |
| `missingContext` | The percentage for everyone else needs a key that the context does not have |

If the percentage of a rule needs a key that the context does not have, Louver skips the rule.

## Create a project

`Louver.layer` creates one project with one environment. To create another project, pass its `environments` too. Louver creates all of them or nothing:

```ts
// create-blog.ts
import { Management } from "@louver/effect/management";
import { Key, Name } from "@louver/effect/text";
import * as Effect from "effect/Effect";

export const createBlog = Effect.gen(function* () {
  const { projects } = yield* Management;

  return yield* projects.create({
    environments: [
      { key: Key.make("staging"), name: Name.make("Staging") },
      { key: Key.make("production"), name: Name.make("Production") },
    ],
    key: Key.make("blog"),
    name: Name.make("Blog"),
  });
});
```

If two environments have the same key or the same name, the call fails with `InvalidProject`. If another project has the key, it fails with `KeyTaken`. If you create or rename an environment later and another one has the name, the call fails with `NameTaken`. Louver ignores case and spaces around the name when it compares names.

## Limit who can change flags

`Management` allows every call by default. If users of your app can change flags, add `actAs` with the id of the user and their role in each project:

```ts
// turn-on-as.ts
import type { FlagDefinition } from "@louver/effect";
import type { ProjectId } from "@louver/effect/id";
import { Management, actAs } from "@louver/effect/management";

export const turnOnAs = (
  flag: FlagDefinition<boolean>,
  userId: string,
  projectId: typeof ProjectId.Type
) =>
  Management.turnOn(flag).pipe(
    actAs({ id: userId, roles: new Map([[projectId, "editor"]]) })
  );
```

- A `viewer` reads.
- An `editor` also changes flags and segments.
- An `admin` can do everything in the project.

If the role is too low, the call fails with `Forbidden`. If the user has no role in the project, it fails with `ProjectNotFound`. The history of a flag shows the id of the user.

To decode ids, keys, and names from a request, use the schemas from `@louver/effect/id` and `@louver/effect/text`.

## Read old configurations

`flags.history(ref)` returns the saved configurations of a flag in one environment, the newest first. `segments.history` does the same for a segment.

One call returns at most 20 configurations, and fewer if they are large. To get older ones, pass the lowest `revision` that you have as `before`. A short list is not the end: you have the whole history when you have revision 1. If nobody has saved a configuration, the list is empty.

## Find out who changed what

Set `audit: true` in `Louver.layer`. Louver then records each change, and you can read the changes of a project:

```ts
const lastChanges = Effect.gen(function* () {
  const { auditLog } = yield* Management;

  return yield* auditLog.ofProject({ projectId });
});
```

You get the last 50 changes, the newest first. To get older changes, pass the `id` of the last one as `before`.

To select changes, add filters. A change must match every filter, and one value of a filter is enough:

```ts
const changesOfAda = Effect.gen(function* () {
  const { auditLog } = yield* Management;

  return yield* auditLog.ofProject({
    actorIds: ["ada"],
    projectId,
    subjects: ["flag", "segment"],
  });
});
```

| Filter | Selects |
| --- | --- |
| `actorIds` | Changes by these users |
| `environmentIds` | Changes in these environments |
| `flagIds` | Changes of these flags and their configurations, also after somebody deleted them |
| `subjects` | Changes of a `project`, `environment`, `member`, `sdkKey`, `flag`, `segment`, `user`, `signIn`, `accessToken`, or `assistant` |

A list can have up to 30 values. For the next page, pass the same filters again.

Each change has a time, the `actorId` from `actAs`, and an `event`. For example, the event `flagConfig.saved` has the id of the environment, and the id and the `key` of the flag. You can still show the `key` after somebody deleted the flag. `actorName` is always `null`, because the names of your users stay in your app.

`auditLog.ofInstallation({})` returns the changes of all projects. If the user does not have the role `"everything"`, it fails with `Forbidden`.

## Run it in production

- Each visible browser tab keeps one connection to `Louver.routes` open. Over HTTP/1.1, a browser allows six connections to one address. Serve the routes over HTTP/2.
- On SQLite, stop the app before you restore a backup.
- On Postgres, restore a backup in one transaction, for example with `pg_restore --single-transaction`. Without it, connected services can stop their updates until you restart them.
- On Postgres, a read or a save fails if it takes longer than one minute, for example because the network dropped the connection. A failed save can still have reached the database, so look at the flag before you save again. Inside a transaction of your app, your app decides how long to wait. The migrations at the start have no limit.
- Louver turns on `PRAGMA foreign_keys` for its SQLite connection. If your app deletes rows that other rows still use, do not share your client with Louver.
