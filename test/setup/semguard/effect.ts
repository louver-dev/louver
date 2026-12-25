import * as Arr from "effect/Array";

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

export const effectFixtures = {
  "array-callbacks-in-place": {
    files: {
      "packages/server/src/arrays/loops.ts":
        "ids.forEach((id) => add(id));\nload(ids)?.forEach((id) => add(id));\nfor (const id of ids) {\n  add(id);\n}\n",
      "packages/server/src/arrays/by-name.ts":
        'import * as own from "./own.ts";\nconst rows = ids.map(load);\nconst known = ids.filter(own.isKnown).map((id) => id);\nconst total = sizes.reduce(add, 0);\nconst bound = ids.map((id) => id, self);\n',
      "packages/server/src/arrays/effect-by-name.ts":
        'import * as Arr from "effect/Array";\nconst sizes = Arr.map(ids, size);\nconst known = Fn.pipe(ids, Arr.filter(own.isKnown));\nconst total = Arr.reduce(sizes, 0, add);\nconst sum = Fn.pipe(sizes, Arr.reduce(0, add));\nconst most = Arr.reduce(sizes, start, (left, right) => add(left, right));\n',
      "packages/server/src/arrays/in-place.ts":
        "const rows = ids.map((id) => load(id));\nconst set = ids.filter(Boolean);\nconst texts = ids.map(String);\n",
      "packages/server/src/arrays/effect.ts":
        'import * as Arr from "effect/Array";\nimport * as Effect from "effect/Effect";\nimport * as Fx from "effect";\nconst rows = Effect.forEach(ids, load);\nconst sizes = Arr.map(ids, (id) => size(id));\nconst texts = Arr.map(ids, String);\nconst names = Fx.Record.map(byId, nameOf);\nconst first = program.pipe(Effect.map(head));\n',
      "test/arrays/tooling.ts": "const rows = ids.flatMap(load);\n",
      "packages/core/src/arrays/plain.ts": "const rows = ids.map(load);\n",
    },
    findings: [
      "test/arrays/tooling.ts:1",
      "packages/server/src/arrays/by-name.ts:2",
      "packages/server/src/arrays/by-name.ts:3",
      "packages/server/src/arrays/by-name.ts:4",
      "packages/server/src/arrays/by-name.ts:5",
      "packages/server/src/arrays/effect-by-name.ts:2",
      "packages/server/src/arrays/effect-by-name.ts:3",
      "packages/server/src/arrays/effect-by-name.ts:4",
      "packages/server/src/arrays/effect-by-name.ts:5",
      "packages/server/src/arrays/loops.ts:1",
      "packages/server/src/arrays/loops.ts:2",
    ],
  },
  "promises-are-awaited": {
    files: {
      "packages/server/src/promises/chains.ts":
        "load(id).then(show);\nconst saved = save(id).catch(() => id);\nclose().finally(done);\nconst row = await load(id);\n",
      "packages/server/src/promises/effect.ts":
        'import * as Effect from "effect/Effect";\nimport * as Stream from "effect/Stream";\nimport * as Fx from "effect";\nconst row = load.pipe(Effect.catch(() => Effect.void));\nconst rows = changes.pipe(Stream.catch(() => Stream.empty));\nconst safe = Fx.Effect.catch(load, () => Fx.Effect.void);\n',
      "packages/client/src/promises/plain.ts": "void load(id).then(show);\n",
    },
    findings: [
      "packages/server/src/promises/chains.ts:1",
      "packages/server/src/promises/chains.ts:2",
      "packages/server/src/promises/chains.ts:3",
    ],
  },
  "closed-set-as-schema": {
    files: {
      "packages/server/src/closed-set/find.ts":
        'const modes = ["light", "dark"] as const;\nexport const readMode = (saved: string) => modes.find((mode) => mode === saved);\n',
      "packages/server/src/closed-set/some.ts":
        'const themes = ["neutral", "blue"] as const;\nexport const isTheme = (saved: string) => themes.some((theme) => saved === theme);\n',
      "packages/server/src/closed-set/effect.ts":
        'import * as Arr from "effect/Array";\nconst modes = ["light", "dark"] as const;\nexport const isMode = (saved: string) => Arr.some(modes, (mode) => mode === saved);\nexport const readMode = (saved: string) => Arr.findFirst(modes, (mode) => mode === saved);\nexport const known = (ids: readonly string[], id: string) => Arr.some(ids, (known) => known === id);\nexport const piped = (saved: string) => Fn.pipe(modes, Arr.findFirst((mode) => mode === saved));\n',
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
      "packages/server/src/closed-set/effect.ts:3",
      "packages/server/src/closed-set/effect.ts:4",
      "packages/server/src/closed-set/effect.ts:6",
      "packages/server/src/closed-set/find.ts:2",
      "packages/server/src/closed-set/some.ts:2",
    ],
  },
  "effect-tests-run": {
    files: {
      "packages/server/test/held-back.test.ts":
        'import { effect, it, layer } from "@effect/vitest";\nit.effect.only("a", body);\nit.effect.skip("b", body);\nit.live.skipIf(isMac)("c", body);\nit.effect.runIf(isMac)("d", body);\nit.effect.fails("e", body);\nit.effect.prop("f", [Id], body, { skip: true });\nit.effect.each([1])("g", body, { only: true });\neffect.only("h", body);\nlayer(Db.layer)("i", (test) => {\n  test.effect.only("j", body);\n});\nconst later = { skip: true };\nit.effect("k", body, later);\n',
      "packages/server/test/running.test.ts":
        'import { it } from "@effect/vitest";\nit.effect("a", body);\nit.effect.each([1])("b", body);\nit.effect.prop("c", [Id], body, { timeout: 100 });\nit.live("d", () => list.skip(1));\nit.effect.prop("e", { skip: Schema.Int }, body);\n',
    },
    findings: Arr.map(
      [2, 3, 4, 5, 6, 7, 8, 9, 11, 13],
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
  "kit-in-ui": {
    files: {
      "apps/dashboard/src/pages/users.ts":
        'import * as Menu from "effect/ui/kit/Menu";\nimport type { FormElement } from "effect/ui/kit/Form";\nimport { Dialog } from "effect/ui/kit";\n',
      "apps/dashboard/src/components/passed-on.ts":
        'export { Dialog } from "effect/ui/kit";\nexport * from "effect/ui/kit/Menu";\nexport * as Select from "effect/ui/kit/Select";\nexport type { FormElement } from "effect/ui/kit/Form";\nexport {\n  Popover,\n} from "effect/ui/kit";\nexport { link } from "effect/ui/Router";\n',
      "apps/dashboard/src/pages/with-own-block.ts":
        'import { Menu } from "@louver/ui/menu";\nimport * as Router from "effect/ui/Router";\n',
      "packages/ui/src/select.ts":
        'import * as KitSelect from "effect/ui/kit/Select";\nexport { Item } from "effect/ui/kit/Select";\n',
    },
    findings: [
      "apps/dashboard/src/components/passed-on.ts:1",
      "apps/dashboard/src/components/passed-on.ts:2",
      "apps/dashboard/src/components/passed-on.ts:3",
      "apps/dashboard/src/components/passed-on.ts:4",
      "apps/dashboard/src/components/passed-on.ts:6",
      "apps/dashboard/src/pages/users.ts:1",
      "apps/dashboard/src/pages/users.ts:2",
      "apps/dashboard/src/pages/users.ts:3",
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
};
