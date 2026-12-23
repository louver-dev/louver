import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Schema from "effect/Schema";

import { repositoryRoot, writeProject } from "./setup/fixture-project.ts";

interface RuleFixture {
  readonly files: Readonly<Record<string, string>>;
  readonly findings: readonly string[];
}

const safetyCases = {
  "src/safety/cast-without-comment.ts":
    'import * as Fn from "effect/Function";\nconst row = Fn.cast<unknown, string>(value);\n',
  "src/safety/renamed-unsafe-coerce.ts":
    'import { unsafeCoerce as coerce } from "effect/Function";\nconst row = coerce(value);\n',
  "src/safety/cast-passed-on.ts":
    'import * as Fn from "effect/Function";\nconst decodeRows = compose(Fn.cast);\n',
  "src/safety/blank-line-before-cast.ts":
    'import * as Fn from "effect/Function";\n// SAFETY: the rows come from our own table.\n\nconst row = Fn.cast(value);\n',
  "src/safety/comment-behind-code.ts":
    'import * as Fn from "effect/Function";\nrun(); // SAFETY: the rows come from our own table.\nconst row = Fn.cast(value);\n',
  "src/safety/comment-above-ordinary-code.ts":
    "// SAFETY: the id is never empty.\nconst id = ids[0];\n",
  "src/safety/comment-above-foreign-cast.ts":
    'import { cast } from "./cast.ts";\n// SAFETY: the rows come from our own table.\nconst row = cast(value);\n',
  "src/safety/comment-above-other-helper.ts":
    'import * as Fn from "effect/Function";\n// SAFETY: the rows come from our own table.\nconst row = Fn.identity(value);\n',
  "src/safety/comment-above-cast-in-object.ts":
    'import * as Fn from "effect/Function";\nconst adapter = {\n  // SAFETY: the caller names the row type, and the factory builds that row.\n  ...Fn.cast<Typed, ByCaller>(typed),\n};\n',
  "src/safety/function-under-own-name.ts":
    'import * as Function from "effect/Function";\n// SAFETY: the rows come from our own table.\nconst row = Function.unsafeCoerce(value);\n',
  "src/safety/effect-namespace.ts":
    'import * as Effect from "effect";\n// SAFETY: the rows come from our own table.\nconst row = Effect.Function.cast(value);\n',
  "src/safety/named-import.ts":
    'import { cast } from "effect/Function";\n// SAFETY: the rows come from our own table.\nconst row = cast(value);\n',
  "src/safety/shadowed-import.ts":
    'import * as Fn from "effect/Function";\nconst rows = (Fn: Rows) => Fn.cast(value);\n',
  "src/safety/other-helpers.ts":
    'import * as Fn from "effect/Function";\nconst done = Fn.constVoid;\n',
};

const fixtures = {
  "array-callbacks-in-place": {
    files: {
      "packages/server/src/arrays/loops.ts":
        "ids.forEach((id) => add(id));\nload(ids)?.forEach((id) => add(id));\nfor (const id of ids) {\n  add(id);\n}\n",
      "packages/server/src/arrays/by-name.ts":
        'import * as own from "./own.ts";\nconst rows = ids.map(load);\nconst known = ids.filter(own.isKnown).map((id) => id);\nconst total = sizes.reduce(add, 0);\n',
      "packages/server/src/arrays/in-place.ts":
        "const rows = ids.map((id) => load(id));\nconst set = ids.filter(Boolean);\nconst texts = ids.map(String);\n",
      "packages/server/src/arrays/effect.ts":
        'import * as Arr from "effect/Array";\nimport * as Effect from "effect/Effect";\nimport * as Fx from "effect";\nconst rows = Effect.forEach(ids, load);\nconst sizes = Arr.map(ids, size);\nconst names = Fx.Record.map(byId, nameOf);\nconst first = program.pipe(Effect.map(head));\n',
      "lint/arrays/tooling.ts": "const rows = ids.flatMap(load);\n",
      "packages/core/src/arrays/plain.ts": "const rows = ids.map(load);\n",
    },
    findings: [
      "lint/arrays/tooling.ts:1",
      "packages/server/src/arrays/by-name.ts:2",
      "packages/server/src/arrays/by-name.ts:3",
      "packages/server/src/arrays/by-name.ts:4",
      "packages/server/src/arrays/loops.ts:1",
      "packages/server/src/arrays/loops.ts:2",
    ],
  },
  "closed-set-as-schema": {
    files: {
      "packages/server/src/closed-set/find.ts":
        'const modes = ["light", "dark"] as const;\nexport const readMode = (saved: string) => modes.find((mode) => mode === saved);\n',
      "packages/server/src/closed-set/some.ts":
        'const themes = ["neutral", "blue"] as const;\nexport const isTheme = (saved: string) => themes.some((theme) => saved === theme);\n',
      "packages/server/src/closed-set/by-id.ts":
        "export const actorOf = (users: readonly User[], id: string) =>\n  users.find((user) => user.id === id);\n",
      "packages/server/src/closed-set/destructured.ts":
        "export const actorOf = (users: readonly User[], id: string) =>\n  users.find(({ id: userId }) => userId === id);\n",
      "packages/server/src/closed-set/dynamic-some.ts":
        "export const isKnown = (ids: readonly string[], id: string) =>\n  ids.some((known) => known === id);\n",
      "packages/server/src/closed-set/larger-condition.ts":
        'const modes = ["light", "dark"] as const;\nexport const other = (saved: string) => modes.find((mode) => mode === saved && isFree(mode));\n',
      "packages/server/src/closed-set/open-list.ts":
        "export const known = (ids: readonly string[], id: string) =>\n  ids.find((candidate) => candidate === id);\n",
      "packages/server/src/closed-set/schema.ts":
        'import * as Schema from "effect/Schema";\nconst ModeSchema = Schema.Literals(["light", "dark"]);\nexport const isMode = Schema.is(ModeSchema);\n',
    },
    findings: [
      "packages/server/src/closed-set/find.ts:2",
      "packages/server/src/closed-set/some.ts:2",
    ],
  },
  "contracts-stay-readonly": {
    files: {
      "packages/contracts/src/mutable.ts":
        'import * as Schema from "effect/Schema";\nexport const Ids = Schema.mutable(Schema.Array(Schema.String));\n',
      "packages/contracts/src/mutable-key.ts":
        'import * as Schema from "effect/Schema";\nexport const Row = Schema.Struct({ id: Schema.mutableKey(Schema.String) });\n',
      "packages/contracts/src/mutable-pipe.ts":
        'import * as Schema from "effect/Schema";\nexport const Ids = Schema.Array(Schema.String).pipe(Schema.mutable);\n',
      "packages/contracts/src/mutable-namespace.ts":
        'import * as Fx from "effect";\nexport const Ids = Fx.Schema.mutable(Fx.Schema.Array(Fx.Schema.String));\n',
      "packages/rpc/src/mutable-import.ts":
        'import * as Schema from "effect/Schema";\nimport { mutable } from "effect/Schema";\nexport const Ids = mutable(Schema.Array(Schema.String));\n',
      "packages/server/src/mutable/drizzle.ts":
        'import * as Schema from "effect/Schema";\nexport const decodeIds = Schema.decodeUnknownEffect(\n  Schema.mutable(Schema.Array(Schema.String))\n);\n',
    },
    findings: [
      "packages/contracts/src/mutable.ts:2",
      "packages/contracts/src/mutable-key.ts:2",
      "packages/contracts/src/mutable-namespace.ts:2",
      "packages/contracts/src/mutable-pipe.ts:2",
      "packages/rpc/src/mutable-import.ts:3",
    ],
  },
  "effect-tests-run": {
    files: {
      "packages/server/test/held-back.test.ts":
        'import { effect, it, layer } from "@effect/vitest";\nit.effect.only("a", body);\nit.effect.skip("b", body);\nit.live.skipIf(isMac)("c", body);\nit.effect.runIf(isMac)("d", body);\nit.effect.fails("e", body);\nit.effect.prop("f", [Id], body, { skip: true });\nit.effect.each([1])("g", body, { only: true });\neffect.only("h", body);\nlayer(Db.layer)("i", (test) => {\n  test.effect.only("j", body);\n});\nconst later = { skip: true };\nit.effect("k", body, later);\n',
      "packages/server/test/running.test.ts":
        'import { it } from "@effect/vitest";\nit.effect("a", body);\nit.effect.each([1])("b", body);\nit.effect.prop("c", [Id], body, { timeout: 100 });\nit.live("d", () => list.skip(1));\nit.effect.prop("e", { skip: Schema.Int }, body);\n',
    },
    findings: [2, 3, 4, 5, 6, 7, 8, 9, 11, 13].map(
      (line) => `packages/server/test/held-back.test.ts:${line}`
    ),
  },
  "effects-run-at-entry": {
    files: {
      "packages/server/src/runs/direct.ts":
        'import * as Effect from "effect/Effect";\nexport const load = () => Effect.runPromise(program);\nexport const read = () => Effect.runSyncExit(program);\n',
      "packages/server/src/runs/piped.ts":
        'import * as Effect from "effect/Effect";\nexport const load = () => program.pipe(Effect.runPromise);\nexport const start = program.pipe(Effect.runForkWith(services));\n',
      "packages/server/src/runs/renamed.ts":
        'import { runPromise as go } from "effect/Effect";\nimport * as Fx from "effect";\nimport * as Eff from "effect/Effect";\nexport const load = () => go(program);\nexport const read = () => Fx.Effect.runSync(program);\nexport const start = () => Eff.runCallback(program);\nconst { runFork } = Eff;\n',
      "packages/server/src/runs/runtime.ts":
        'import * as ManagedRuntime from "effect/ManagedRuntime";\nexport const runtime = ManagedRuntime.make(AppLayer);\n',
      "packages/server/src/runs/runtime-import.ts":
        'import { make } from "effect/ManagedRuntime";\nexport const runtime = make(AppLayer);\n',
      "packages/server/src/runs/fiber-set.ts":
        'import * as Effect from "effect/Effect"; import * as FiberSet from "effect/FiberSet";\nexport const listen = Effect.gen(function* () {\n  const runPromise = yield* FiberSet.makeRuntimePromise();\n  client.onChange(() => runPromise(reload));\n});\n',
      "packages/client/src/runs/other.ts":
        'import { Effect } from "./own.ts";\nexport const load = () => Effect.runPromise(program);\n',
      "packages/core/src/runs/effect.ts":
        'import * as Effect from "effect/Effect";\nexport const load = () => Effect.runPromise(program);\n',
      "packages/server/test/runs/load.test.ts":
        'import * as Effect from "effect/Effect";\nexport const loaded = Effect.runPromise(program);\n',
      "apps/worker/src/runs/direct.ts":
        'import * as Effect from "effect/Effect";\nexport const start = () => Effect.runFork(program);\n',
      "apps/worker/src/runs/runtime.ts":
        'import * as ManagedRuntime from "effect/ManagedRuntime";\nconst runtime = ManagedRuntime.make(AppLayer);\nexport default { fetch: (request: Request) => runtime.runPromise(handle(request)) };\n',
      "apps/worker/src/runs/main.ts":
        'import * as NodeRuntime from "@effect/platform-node/NodeRuntime";\nNodeRuntime.runMain(program);\n',
      "scripts/runs/main.ts":
        'import * as NodeRuntime from "@effect/platform-node/NodeRuntime";\nNodeRuntime.runMain(program);\n',
    },
    findings: [
      "apps/worker/src/runs/direct.ts:2",
      "packages/server/src/runs/direct.ts:2",
      "packages/server/src/runs/direct.ts:3",
      "packages/server/src/runs/piped.ts:2",
      "packages/server/src/runs/piped.ts:3",
      "packages/server/src/runs/renamed.ts:4",
      "packages/server/src/runs/renamed.ts:5",
      "packages/server/src/runs/renamed.ts:6",
      "packages/server/src/runs/renamed.ts:7",
      "packages/server/src/runs/runtime-import.ts:2",
      "packages/server/src/runs/runtime.ts:2",
    ],
  },
  "failures-are-values": {
    files: {
      "packages/server/src/failures/throws.ts":
        'export const parse = () => {\n  throw new Error("invalid");\n};\n',
      "packages/server/src/failures/fails.ts":
        'import * as Effect from "effect/Effect";\nexport const parse = () => Effect.fail(new Invalid());\n',
      "packages/server/src/failures/fails-with-string.ts":
        'import * as Effect from "effect/Effect";\nexport const parse = () => Effect.fail("invalid");\nexport const read = () => Effect.fail(`invalid`);\nexport const find = (id: string) => Effect.fail("missing " + id);\n',
      "packages/server/src/failures/catches-as-string.ts":
        'import * as Effect from "effect/Effect";\nexport const load = Effect.tryPromise({\n  catch: () => "unreachable",\n  try: () => fetchFlags(),\n});\nexport const save = Effect.tryPromise({ catch: String, try: () => saveFlags() });\nexport const drop = Effect.tryPromise({ catch: (cause) => String(cause), try: () => dropFlags() });\n',
      "packages/server/src/failures/fails-under-other-name.ts":
        'import { fail } from "effect/Effect";\nimport * as Eff from "effect/Effect";\nexport const parse = () => fail("invalid");\nexport const read = (cause: unknown) => Eff.fail(String(cause));\n',
      "packages/server/src/failures/maps-to-string.ts":
        'import * as Effect from "effect/Effect";\nexport const load = read.pipe(Effect.mapError(() => "unreachable"));\nexport const parse = Effect.failSync(() => "invalid");\nexport const find = read.pipe(Effect.filterOrFail(isKnown, () => `missing`));\nexport const save = write.pipe(Effect.orElseFail(() => new Unreachable()));\n',
      "packages/server/src/failures/catches-as-error.ts":
        'import * as Effect from "effect/Effect";\nexport const load = Effect.tryPromise({\n  catch: (cause) => new Unreachable({ cause, reason: "network" }),\n  try: () => fetchFlags(),\n});\n',
      "packages/server/test/failures/string.test.ts":
        'import * as Effect from "effect/Effect";\nexport const broken = Effect.fail("boom");\n',
    },
    findings: [
      "packages/server/src/failures/throws.ts:2",
      "packages/server/src/failures/fails-with-string.ts:2",
      "packages/server/src/failures/fails-with-string.ts:3",
      "packages/server/src/failures/fails-with-string.ts:4",
      "packages/server/src/failures/catches-as-string.ts:3",
      "packages/server/src/failures/catches-as-string.ts:6",
      "packages/server/src/failures/catches-as-string.ts:7",
      "packages/server/src/failures/fails-under-other-name.ts:3",
      "packages/server/src/failures/fails-under-other-name.ts:4",
      "packages/server/src/failures/maps-to-string.ts:2",
      "packages/server/src/failures/maps-to-string.ts:3",
      "packages/server/src/failures/maps-to-string.ts:4",
    ],
  },
  "http-status-by-name": {
    files: {
      "packages/server/src/status/number.ts":
        "export const missing = { status: 404 };\n",
      "packages/server/src/status/name.ts":
        'export const missing = HttpApiSchema.status("NotFound");\n',
      "packages/server/src/status/annotation-number.ts":
        "export const annotations = { httpApiStatus: 404 };\n",
      "packages/server/src/status/set-number.ts":
        "export const gone = HttpServerResponse.setStatus(response, 410);\nexport const missing = response.pipe(HttpServerResponse.setStatus(404));\n",
      "packages/server/src/status/chosen-number.ts":
        "export const answer = { status: isKnown ? 200 : 404 };\nexport const size = isLarge ? 400 : 200;\n",
      "packages/server/src/status/annotation-name.ts":
        'export const annotations = { httpApiStatus: HttpStatus.fromLiteral("NotFound") };\n',
      "packages/server/test/status/asserted-number.ts":
        "assert.strictEqual(response.status, 404);\nassert.strictEqual(404, response.status);\nassert.notStrictEqual(response.status, 404);\nexpect(response.status).toBe(404);\n",
      "packages/server/test/status/asserted-name.ts":
        'assert.strictEqual(response.status, HttpStatus.fromLiteral("NotFound"));\nassert.strictEqual(rows.length, 404);\n',
    },
    findings: [
      "packages/server/src/status/annotation-number.ts:1",
      "packages/server/src/status/chosen-number.ts:1",
      "packages/server/src/status/chosen-number.ts:1",
      "packages/server/src/status/number.ts:1",
      "packages/server/src/status/set-number.ts:1",
      "packages/server/src/status/set-number.ts:2",
      "packages/server/test/status/asserted-number.ts:1",
      "packages/server/test/status/asserted-number.ts:2",
      "packages/server/test/status/asserted-number.ts:3",
      "packages/server/test/status/asserted-number.ts:4",
    ],
  },
  "process-listener-released": {
    files: {
      "packages/server/src/listeners/kept.ts":
        'export const listen = Effect.sync(() => process.on("SIGTERM", stop));\n',
      "packages/server/src/listeners/other-event.ts":
        'export const listen = Effect.acquireRelease(\n  Effect.sync(() => process.on("SIGTERM", stop)),\n  () => Effect.sync(() => process.off("SIGINT", stop))\n);\n',
      "packages/server/src/listeners/other-function.ts":
        'export const listen = Effect.acquireRelease(\n  Effect.sync(() => process.on("SIGTERM", () => stop())),\n  () => Effect.sync(() => process.off("SIGTERM", () => stop()))\n);\n',
      "packages/server/src/listeners/other-acquired.ts":
        'export const listen = Effect.acquireRelease(\n  Effect.sync(() => {\n    process.on("SIGTERM", () => stop());\n    return stop;\n  }),\n  (listener) => Effect.sync(() => process.off("SIGTERM", listener))\n);\n',
      "packages/server/src/listeners/acquired-by-name.ts":
        'const acquire = Effect.sync(() => process.on("SIGTERM", stop));\nexport const listen = Effect.acquireRelease(acquire, () =>\n  Effect.sync(() => process.off("SIGTERM", stop))\n);\n',
      "packages/server/src/listeners/release-without-off.ts":
        'export const listen = Effect.acquireRelease(\n  Effect.sync(() => process.on("SIGTERM", stop)),\n  () => Effect.logInfo("released")\n);\n',
      "packages/server/src/listeners/released-from-acquire.ts":
        'export const listen = Effect.acquireRelease(\n  Effect.sync(() => {\n    const onStop = () => stop();\n    process.on("SIGTERM", onStop);\n    return onStop;\n  }),\n  (listener) => Effect.sync(() => process.off("SIGTERM", listener))\n);\n',
      "packages/server/src/listeners/released.ts":
        'export const listen = Effect.acquireRelease(\n  Effect.sync(() => process.on("SIGTERM", stop)),\n  () => Effect.sync(() => process.off("SIGTERM", stop))\n);\n',
    },
    findings: [
      "packages/server/src/listeners/kept.ts:1",
      "packages/server/src/listeners/other-acquired.ts:3",
      "packages/server/src/listeners/other-event.ts:2",
      "packages/server/src/listeners/other-function.ts:2",
      "packages/server/src/listeners/release-without-off.ts:2",
    ],
  },
  "query-runs-on-both-databases": {
    files: {
      "packages/server/src/queries/run-by-method.ts":
        "const first = db.select().from(flags).get();\nconst all = db.select().from(flags).all();\nconst raw = db.select().from(flags).values();\nconst done = db.delete(flags).run();\nconst bound = db.select().from(flags).values({ key });\n",
      "packages/server/src/queries/limited-write.ts":
        "const { update } = db;\nconst renamed = update(flags).set(name).limit(1);\nconst gone = db.delete(flags).orderBy(flags.id);\n",
      "packages/server/src/queries/kept-query.ts":
        "const query = db.select().from(flags);\nconst first = query.get();\n",
      "packages/server/src/queries/renamed.ts":
        'import { Database } from "@louver/db/database";\nconst program = Effect.gen(function* () {\n  const { select: read, update: change } = yield* Database;\n  const first = yield* read().from(flags).get();\n  const all = yield* read().from(flags).all();\n  yield* change(flags).set(name);\n  return yield* read().from(flags).orderBy(flags.id);\n});\n',
      "packages/server/src/queries/on-both.ts":
        "const added = db.insert(flags).values({ key });\nconst newest = db.select().from(flags).orderBy(flags.id).limit(1);\nconst known = new Map().get(key);\nconst every = known.values();\n",
    },
    findings: [
      "packages/server/src/queries/kept-query.ts:2",
      "packages/server/src/queries/limited-write.ts:2",
      "packages/server/src/queries/limited-write.ts:3",
      "packages/server/src/queries/renamed.ts:4",
      "packages/server/src/queries/renamed.ts:5",
      "packages/server/src/queries/run-by-method.ts:1",
      "packages/server/src/queries/run-by-method.ts:2",
      "packages/server/src/queries/run-by-method.ts:3",
      "packages/server/src/queries/run-by-method.ts:4",
      "packages/server/src/queries/run-by-method.ts:5",
    ],
  },
  "rpc-groups-in-rpc": {
    files: {
      "src/rpc/group.ts":
        'import * as Rpc from "effect/rpc/Rpc"; import * as RpcGroup from "effect/rpc/RpcGroup";\nexport const Rpcs = RpcGroup.make(Rpc.make("list"));\n',
      "packages/rpc/src/group.ts":
        'import * as Rpc from "effect/rpc/Rpc"; import * as RpcGroup from "effect/rpc/RpcGroup";\nexport const Rpcs = RpcGroup.make(Rpc.make("list"));\n',
    },
    findings: ["src/rpc/group.ts:2"],
  },
  "rpc-middleware-last": {
    files: {
      "packages/rpc/src/added-after-middleware.ts":
        'import * as Rpc from "effect/rpc/Rpc"; import * as RpcGroup from "effect/rpc/RpcGroup";\nexport const Rpcs = RpcGroup.make(Rpc.make("list"))\n  .middleware(Authenticated)\n  .add(Rpc.make("export"));\n',
      "packages/rpc/src/added-to-renamed.ts":
        'import * as Rpc from "effect/rpc/Rpc"; import * as Group from "effect/rpc/RpcGroup";\nexport const Rpcs = Group.make(Rpc.make("list")).middleware(Authenticated).add(Rpc.make("export"));\n',
      "packages/rpc/src/added-to-class.ts":
        'import * as Rpc from "effect/rpc/Rpc"; import * as RpcGroup from "effect/rpc/RpcGroup";\nclass Rpcs extends RpcGroup.make(Rpc.make("list")).middleware(Authenticated) {}\nexport const All = Rpcs.add(Rpc.make("export"));\n',
      "packages/rpc/src/added-to-variable.ts":
        'import * as Rpc from "effect/rpc/Rpc"; import * as RpcGroup from "effect/rpc/RpcGroup";\nconst Rpcs = RpcGroup.make(Rpc.make("list")).middleware(Authenticated);\nexport const All = Rpcs.merge(OtherRpcs);\n',
      "packages/rpc/src/merged-with-own-middleware.ts":
        'import * as Rpc from "effect/rpc/Rpc"; import * as RpcGroup from "effect/rpc/RpcGroup";\nconst Admin = RpcGroup.make(Rpc.make("list")).middleware(AdminOnly);\nconst Users = RpcGroup.make(Rpc.make("get")).middleware(Authenticated);\nexport const All = Admin.merge(Users);\nexport const More = Admin.merge(RpcGroup.make(Rpc.make("me")).middleware(Authenticated));\n',
      "packages/rpc/src/merged-with-one-uncovered.ts":
        'import * as Rpc from "effect/rpc/Rpc"; import * as RpcGroup from "effect/rpc/RpcGroup";\nconst Admin = RpcGroup.make(Rpc.make("list")).middleware(AdminOnly);\nconst Users = RpcGroup.make(Rpc.make("get")).middleware(Authenticated);\nexport const All = Admin.merge(Users, RpcGroup.make(Rpc.make("me")));\n',
      "packages/rpc/src/variable-before-middleware.ts":
        'import * as Rpc from "effect/rpc/Rpc"; import * as RpcGroup from "effect/rpc/RpcGroup";\nconst Rpcs = RpcGroup.make(Rpc.make("list"));\nexport const All = Rpcs.add(Rpc.make("export")).middleware(Authenticated);\n',
      "packages/rpc/src/added-before-middleware.ts":
        'import * as Rpc from "effect/rpc/Rpc"; import * as RpcGroup from "effect/rpc/RpcGroup";\nexport const Rpcs = RpcGroup.make(Rpc.make("list"))\n  .add(Rpc.make("export"))\n  .middleware(Authenticated);\n',
    },
    findings: [
      "packages/rpc/src/added-after-middleware.ts:2",
      "packages/rpc/src/added-to-class.ts:3",
      "packages/rpc/src/added-to-renamed.ts:2",
      "packages/rpc/src/added-to-variable.ts:3",
      "packages/rpc/src/merged-with-one-uncovered.ts:4",
    ],
  },
  "safety-comment-on-conversion": {
    files: safetyCases,
    findings: [
      "src/safety/cast-without-comment.ts:2",
      "src/safety/renamed-unsafe-coerce.ts:2",
      "src/safety/cast-passed-on.ts:2",
      "src/safety/blank-line-before-cast.ts:2",
      "src/safety/blank-line-before-cast.ts:4",
      "src/safety/comment-behind-code.ts:2",
      "src/safety/comment-behind-code.ts:3",
      "src/safety/comment-above-ordinary-code.ts:1",
      "src/safety/comment-above-foreign-cast.ts:2",
      "src/safety/comment-above-other-helper.ts:2",
    ],
  },
  "secrets-are-redacted": {
    files: {
      "packages/contracts/src/secrets/plain.ts":
        'import * as Schema from "effect/Schema";\nexport const Login = Schema.Struct({ password: Schema.String });\n',
      "packages/contracts/src/secrets/checked.ts":
        'import * as Schema from "effect/Schema";\nexport const Link = Schema.Struct({\n  resetToken: Schema.NonEmptyString.check(isShort),\n});\n',
      "packages/rpc/src/secrets/optional.ts":
        'import * as Schema from "effect/Schema";\nexport const payload = { clientSecret: Schema.optionalKey(Schema.String) };\n',
      "packages/contracts/src/secrets/redacted.ts":
        'import * as Schema from "effect/Schema";\nexport const Login = Schema.Struct({ password: Schema.Redacted(Schema.String.check(isLong)) });\n',
      "packages/contracts/src/secrets/optional-redacted.ts":
        'import * as Schema from "effect/Schema";\nexport const Login = Schema.Struct({ token: Schema.optionalKey(Schema.Redacted(Schema.String)) });\n',
      "packages/contracts/src/secrets/other-names.ts":
        'import * as Schema from "effect/Schema";\nexport const Key = Schema.Struct({ name: Schema.String, passwordLinkId: Schema.String });\n',
      "packages/db/src/secrets/elsewhere.ts":
        'import * as Schema from "effect/Schema";\nexport const Row = Schema.Struct({ password: Schema.String });\n',
    },
    findings: [
      "packages/contracts/src/secrets/checked.ts:3",
      "packages/contracts/src/secrets/plain.ts:2",
      "packages/rpc/src/secrets/optional.ts:2",
    ],
  },
  "tests-mirror-src": {
    files: {
      "src/mirrored/module.ts": "export const value = 1;\n",
      "test/mirrored/module.test.ts": "export const checked = 1;\n",
      "test/unmirrored/module.test.ts": "export const checked = 1;\n",
    },
    findings: ["test/unmirrored/module.test.ts:1"],
  },
  "transaction-runs-one-by-one": {
    files: {
      "packages/server/src/transactions/direct.ts":
        "const saved = db.transaction(\n  Effect.all([a, b], { concurrency: 2 })\n);\n",
      "packages/server/src/transactions/in-function.ts":
        'const saved = writeProject(id, () =>\n  Effect.gen(function* () {\n    yield* Effect.all([a, b], { concurrency: "unbounded" });\n  })\n);\n',
      "packages/server/src/transactions/by-name.ts":
        'import * as Effect from "effect/Effect"; const write = Effect.fnUntraced(function* () {\n  yield* Effect.forEach(rows, save, { concurrency: 4 });\n});\nconst saved = writeProject(id, () => write());\n',
      "packages/server/src/transactions/one-by-one.ts":
        "const saved = db.transaction(\n  Effect.all([a, b], { concurrency: 1 })\n);\n",
      "packages/server/src/transactions/in-pipe.ts":
        "const write = () => Effect.all([a, b], { concurrency: 3 });\nconst saved = lock.pipe(\n  Effect.andThen(write()),\n  sql.withTransaction,\n  Effect.andThen(Effect.all([c, d], { concurrency: 2 }))\n);\nconst other = Effect.all([a, b], { concurrency: 2 }).pipe(sql.withTransaction);\n",
      "packages/server/src/transactions/as-last-step.ts":
        "const create = Effect.fn(function* () {\n  yield* Effect.all([a, b], { concurrency: 2 });\n}, (write) => db.transaction(write));\nconst added = db.expectUnique(Effect.all([a, b], { concurrency: 2 }));\nconst both = db.transaction(Effect.zip(a, b, { concurrent: true }));\n",
      "packages/server/src/transactions/race-and-fork.ts":
        "const first = db.transaction(Effect.race(a, b));\nconst saved = db.transaction(\n  Effect.gen(function* () {\n    yield* save.pipe(Effect.forkChild);\n  })\n);\nconst outside = Effect.race(a, b);\n",
      "packages/server/src/transactions/before.ts":
        "const read = Effect.all([a, b], { concurrency: 2 });\nconst saved = read.pipe(Effect.flatMap((rows) => db.transaction(save(rows))));\nconst done = Effect.gen(function* () {\n  const rows = yield* read;\n  const more = yield* Effect.all([a, b], { concurrency: 2 });\n  yield* db.transaction(save(rows, more));\n});\n",
    },
    findings: [
      "packages/server/src/transactions/as-last-step.ts:2",
      "packages/server/src/transactions/as-last-step.ts:4",
      "packages/server/src/transactions/as-last-step.ts:5",
      "packages/server/src/transactions/by-name.ts:2",
      "packages/server/src/transactions/direct.ts:2",
      "packages/server/src/transactions/in-function.ts:3",
      "packages/server/src/transactions/in-pipe.ts:1",
      "packages/server/src/transactions/in-pipe.ts:7",
      "packages/server/src/transactions/race-and-fork.ts:1",
      "packages/server/src/transactions/race-and-fork.ts:4",
    ],
  },
} satisfies Record<string, RuleFixture>;

const ReportSchema = Schema.Struct({
  rules: Schema.Array(Schema.Struct({ name: Schema.String })),
  violations: Schema.Array(
    Schema.Struct({
      file: Schema.String,
      line: Schema.Int,
      rule: Schema.String,
    })
  ),
});

const checkFixtures = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const root = yield* repositoryRoot;

  const files = Object.fromEntries(
    Object.values(fixtures).flatMap((fixture) => Object.entries(fixture.files))
  );

  const project = yield* writeProject({
    ...files,
    "semguard.toml": `[project]\nlanguages = ["typescript"]\n\n[rules]\npacks = []\n`,
  });

  yield* fs.copy(path.join(root, ".semguard"), path.join(project, ".semguard"));

  const output = yield* spawner.string(
    ChildProcess.make(path.join(root, "node_modules/.bin/semguard"), [
      "check",
      "--root",
      project,
      "--no-server",
      "--no-cache",
      "--format",
      "json",
    ])
  );

  return yield* Schema.decodeEffect(Schema.fromJsonString(ReportSchema))(
    output
  );
}).pipe(Effect.scoped);

class Report extends Context.Service<Report>()(
  "louver-monorepo/test/semguard.test/Report",
  {
    make: checkFixtures,
  }
) {
  static readonly layer = Layer.effect(this, this.make).pipe(
    Layer.provide(NodeServices.layer)
  );
}

const byText = (left: string, right: string) => left.localeCompare(right);

layer(Report.layer)("project semguard rules", (it) => {
  it.effect("each have a fixture", () =>
    Effect.gen(function* () {
      const { rules } = yield* Report;

      assert.deepStrictEqual(
        rules.map(({ name }) => name).toSorted(byText),
        Object.keys(fixtures).toSorted(byText)
      );
    })
  );

  it.effect.each(Object.entries(fixtures))(
    "%s finds its violations and accepts the allowed cases",
    ([rule, { findings }]) =>
      Effect.gen(function* () {
        const { violations } = yield* Report;

        const found = violations
          .filter((violation) => violation.rule === rule)
          .map(({ file, line }) => `${file}:${line}`);

        assert.deepStrictEqual(
          found.toSorted(byText),
          findings.toSorted(byText)
        );
      })
  );
});
