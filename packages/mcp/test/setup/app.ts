import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import type { FlagDefinition } from "@louver/effect";
import { Flags } from "@louver/effect";
import { Management } from "@louver/effect/management";
import * as Louver from "@louver/effect/sqlite/node";
import * as LouverMcp from "@louver/mcp";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import type * as Headers from "effect/http/Headers";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Stream from "effect/Stream";

export const production = { environment: "production", project: "shop" };

const usersOf = Effect.gen(function* () {
  const { projects } = yield* Management;
  const all = yield* projects.list;

  const inEachProject = (role: "admin" | "editor" | "viewer") =>
    new Map(Arr.map(all, ({ id }) => [id, role] as const));

  return {
    admin: inEachProject("admin"),
    editor: inEachProject("editor"),
    owner: "everything",
    stranger: new Map<never, never>(),
    viewer: inEachProject("viewer"),
  } as const;
});

export type User = keyof Effect.Success<typeof usersOf>;

const authenticate = Effect.fnUntraced(function* (headers: Headers.Headers) {
  const rolesByUser = yield* usersOf;
  const users = Record.toEntries(rolesByUser);

  return Arr.findFirst(
    users,
    ([id]) => headers["authorization"] === `Bearer ${id}`
  ).pipe(Option.map(([id, roles]) => ({ id, roles: Effect.succeed(roles) })));
});

export const Mcp = Layer.unwrap(
  Effect.gen(function* () {
    const management = yield* Management;

    return LouverMcp.layer({
      authenticate: (headers) =>
        authenticate(headers).pipe(
          Effect.provideService(Management, management)
        ),
      membersOf: () =>
        Effect.succeed([
          { id: "ada", name: "Ada", role: "owner" },
          { id: "bob", name: "Bob", role: "viewer" },
        ]),
      resourceMetadataUrl: "https://louver.example/metadata",
    });
  })
);

export const serve = <E, R>(routes: Layer.Layer<never, E, R>) =>
  HttpRouter.serve(routes, {
    disableListenLog: true,
    disableLogger: true,
  }).pipe(
    Layer.provideMerge(NodeHttpServer.layerTest),
    Layer.provideMerge(
      Louver.layer({ ...production, audit: true, file: ":memory:" })
    )
  );

export const App = serve(Mcp);

/** Waits until the app serves the value to the user. */
export const awaitServed = Effect.fnUntraced(function* <Value>(
  flag: FlagDefinition<Value>,
  key: string,
  expected: Value
) {
  const flags = yield* Flags;

  yield* flags.changes(flag).pipe(
    Stream.filter((value) => value === expected),
    Stream.runHead,
    Effect.timeout("10 seconds"),
    Flags.withContext({ user: { key } })
  );
});
