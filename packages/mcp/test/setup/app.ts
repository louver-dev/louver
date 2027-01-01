import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import { evaluate } from "@louver/core/evaluate";
import type { Json } from "@louver/core/json";
import { layerFromFile } from "@louver/db/test-node";
import * as LouverMcp from "@louver/mcp";
import { databaseAudit } from "@louver/server/audit";
import { AuditLog } from "@louver/server/audit-log";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Projects } from "@louver/server/projects";
import { Rulesets } from "@louver/server/rulesets";
import { Segments } from "@louver/server/segments";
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
  const projects = yield* Projects;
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

export const mcpWith = (
  membersOf: Parameters<typeof LouverMcp.layer>[0]["membersOf"]
) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const projects = yield* Projects;

      return LouverMcp.layer({
        membersOf,
        authenticate: (headers) =>
          authenticate(headers).pipe(Effect.provideService(Projects, projects)),
        resourceMetadataUrl: "https://louver.example/metadata",
      });
    })
  );

export const Mcp = mcpWith(() =>
  Effect.succeed([
    { id: "ada", name: "Ada", role: "owner" },
    { id: "bob", name: "Bob", role: "viewer" },
  ])
);

const named = (key: string) => ({
  key: EntityKeySchema.make(key),
  name: NameSchema.make(key),
});

const shopId = Effect.gen(function* () {
  const projects = yield* Projects;

  const [{ id }] = yield* Effect.filterOrFail(
    projects.list,
    Arr.isReadonlyArrayNonEmpty
  );

  return id;
});

export const createProduction = Effect.gen(function* () {
  const environments = yield* Environments;
  const projectId = yield* shopId;

  yield* environments.create({ ...named(production.environment), projectId });
});

const Shop = Layer.effectDiscard(
  Effect.gen(function* () {
    const projects = yield* Projects;

    yield* projects.create(named(production.project));

    yield* createProduction;
  })
);

const Services = Shop.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      AuditLog.layer,
      Environments.layer,
      Flags.layer,
      Projects.layer,
      Rulesets.layer,
      Segments.layer
    )
  ),
  Layer.provide(databaseAudit),
  Layer.provide(layerFromFile(":memory:"))
);

export const serve = <E, R>(routes: Layer.Layer<never, E, R>) =>
  HttpRouter.serve(routes, {
    disableListenLog: true,
    disableLogger: true,
  }).pipe(
    Layer.provideMerge(NodeHttpServer.layerTest),
    Layer.provideMerge(Services)
  );

export const App = serve(Mcp);

export const environmentIdOf = Effect.fnUntraced(function* (key: string) {
  const environments = yield* Environments;
  const projectId = yield* shopId;

  const { id: environmentId } = yield* environments
    .list(projectId)
    .pipe(
      Effect.map(Arr.findFirst((one) => one.key === key)),
      Effect.flatMap(Effect.fromOption)
    );

  return { environmentId, projectId };
});

/** Waits until production serves the value to the user. */
export const awaitServed = Effect.fnUntraced(function* (
  flag: string,
  key: string,
  expected: Json
) {
  const rulesets = yield* Rulesets;
  const { environmentId } = yield* environmentIdOf(production.environment);

  yield* rulesets.changes(environmentId).pipe(
    Stream.map((ruleset) => evaluate(ruleset, flag, { user: { key } })),
    Stream.filter(
      (found) => found.type === "served" && found.value === expected
    ),
    Stream.runHead,
    Effect.timeout("10 seconds")
  );
});
