export const dataFixtures = {
  "rules-off-with-reason": {
    files: {
      "lint-presets.config.ts":
        'export const disable = (rule: string) => ({ [rule]: "off" });\n',
      "lint.config.ts":
        'export const rules = {\n  "no-eval": "off",\n  "no-alert": ["off", { max: 1 }],\n  "no-empty": "allow",\n  "no-var": "error",\n  ...disable({ "Tools read them": ["no-console"] }),\n};\n',
      "packages/core/src/switch.ts": 'export const state = "off";\n',
      "packages/core/vite.config.ts":
        'export default { lint: { rules: { "no-eval": "off" } } };\n',
      "packages/client/vite.config.ts":
        'export default {\n  build: { assetsInlineLimit: 0 },\n  lint: { rules: {\n    eqeqeq: 0,\n    "no-alert": [0],\n    "no-empty": `off`,\n    "max-params": ["error", 0],\n    "no-magic-numbers": ["error", { ignore: [0], max: 0 }],\n    ...{ curly: 0 },\n  } },\n};\nexport const shared = { "no-var": 0 };\n',
    },
    findings: [
      "lint.config.ts:2",
      "lint.config.ts:3",
      "lint.config.ts:4",
      "packages/client/vite.config.ts:4",
      "packages/client/vite.config.ts:5",
      "packages/client/vite.config.ts:6",
      "packages/client/vite.config.ts:9",
      "packages/client/vite.config.ts:12",
      "packages/core/vite.config.ts:1",
    ],
  },
  "contracts-stay-readonly": {
    files: {
      "packages/contracts/src/mutable.ts":
        'import * as Schema from "effect/Schema";\nexport const Ids = Schema.mutable(Schema.Array(Schema.String));\n',
      "packages/contracts/src/mutable-key.ts":
        'import * as Schema from "effect/Schema";\nexport const Row = Schema.Struct({ id: Schema.mutableKey(Schema.String) });\n',
      "packages/api/src/mutable-pipe.ts":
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
      "packages/api/src/mutable-pipe.ts:2",
      "packages/rpc/src/mutable-import.ts:3",
    ],
  },
  "handlers-call-services": {
    files: {
      "packages/server/src/handlers/rpc.ts":
        'import { eq } from "drizzle-orm";\nexport const Handlers = FlagRpcs.toLayer({ list: (id) => db.select().from(flags).where(eq(flags.id, id)) });\n',
      "packages/api/src/handlers/routes.ts":
        'import { Database } from "@louver/db/database";\nimport * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";\nexport const Routes = HttpApiBuilder.group(Api, "flags", (handlers) => handlers.handle("list", () => Database));\n',
      "packages/server/src/handlers/service.ts":
        'import { Flags } from "@louver/server/flags";\nexport const Handlers = FlagRpcs.toLayer({ list: (id) => Flags.list(id) });\n',
      "packages/server/src/handlers/flags.ts":
        'import { eq } from "drizzle-orm";\nexport const byId = (id) => eq(flags.id, id);\n',
      "packages/server/test/handlers/fake.ts":
        'import { eq } from "drizzle-orm";\nexport const Handlers = FlagRpcs.toLayer({ list: () => eq(flags.id, "a") });\n',
    },
    findings: [
      "packages/api/src/handlers/routes.ts:1",
      "packages/server/src/handlers/rpc.ts:1",
    ],
  },
  "database-is-db": {
    files: {
      "packages/server/src/database/taken-apart.ts":
        'import { Database } from "@louver/db/database";\nimport * as Effect from "effect/Effect";\nconst program = Effect.gen(function* () {\n  const { select, update: change } = yield* Database;\n  yield* change(flags).set(name);\n});\n',
      "packages/server/src/database/taken-apart-later.ts":
        'import { Database } from "@louver/db/database";\nimport * as Effect from "effect/Effect";\nconst program = Effect.gen(function* () {\n  const db = yield* Database;\n  const { update } = db;\n  yield* update(flags).set(name);\n});\n',
      "packages/server/src/database/other-name.ts":
        'import { Database } from "@louver/db/database";\nimport * as Effect from "effect/Effect";\nconst program = Effect.gen(function* () {\n  const database = yield* Database;\n  yield* database.delete(flags);\n});\n',
      "packages/server/src/database/in-callback.ts":
        'import { Database } from "@louver/db/database";\nimport * as Effect from "effect/Effect";\nconst rename = Effect.flatMap(Database, ({ update }) => update(flags).set(name));\nconst remove = Database.pipe(Effect.flatMap((database) => database.delete(flags)));\n',
      "packages/server/src/database/in-pair.ts":
        'import { Database } from "@louver/db/database";\nimport * as Effect from "effect/Effect";\nconst first = Effect.zipWith(Database, Table, (store, table) => store.delete(table));\nconst second = Effect.zipWith(Table, Database, (table, store) => store.delete(table));\n',
      "packages/server/src/database/in-steps.ts":
        'import { Database } from "@louver/db/database";\nimport * as Effect from "effect/Effect";\nconst remove = Effect.flatMap(Database, Effect.fnUntraced(function* (database) {\n  yield* database.delete(flags);\n}));\n',
      "packages/server/src/database/in-use.ts":
        'import { Database } from "@louver/db/database";\nimport * as Effect from "effect/Effect";\nimport * as Fn from "effect/Function";\nconst remove = Database.use((database) => database.delete(flags));\nconst rename = Database.useSync(({ update }) => update(flags));\nconst clear = Fn.pipe(Database, Effect.flatMap((database) => database.delete(flags)));\n',
      "packages/server/src/database/second-name.ts":
        'import { Database } from "@louver/db/database";\nimport * as Effect from "effect/Effect";\nconst program = Effect.gen(function* () {\n  const db = yield* Database;\n  const second = db;\n  const remove = db.delete;\n});\n',
      "packages/server/test/database/is-db.ts":
        'import { Database } from "@louver/db/database";\nimport * as Effect from "effect/Effect";\nconst program = Effect.gen(function* () {\n  const db = yield* Database;\n  const { flags } = db.tables;\n  const [flag] = yield* db.select().from(flags);\n});\nconst count = Effect.flatMap(Database, (db) => db.$count(db.tables.flags));\nconst both = Effect.zipWith(Key, Database, (key, db) => db.$count(key));\nconst used = Database.use((db) => db.$count(flags));\n',
    },
    findings: [
      "packages/server/src/database/in-callback.ts:3",
      "packages/server/src/database/in-callback.ts:4",
      "packages/server/src/database/in-pair.ts:3",
      "packages/server/src/database/in-pair.ts:4",
      "packages/server/src/database/in-steps.ts:3",
      "packages/server/src/database/in-use.ts:4",
      "packages/server/src/database/in-use.ts:5",
      "packages/server/src/database/in-use.ts:6",
      "packages/server/src/database/other-name.ts:4",
      "packages/server/src/database/second-name.ts:5",
      "packages/server/src/database/second-name.ts:6",
      "packages/server/src/database/taken-apart-later.ts:5",
      "packages/server/src/database/taken-apart.ts:4",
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
      "packages/server/src/queries/on-both.ts":
        "const added = db.insert(flags).values({ key });\nconst newest = db.select().from(flags).orderBy(flags.id).limit(1);\nconst known = new Map().get(key);\nconst every = known.values();\n",
    },
    findings: [
      "packages/server/src/queries/kept-query.ts:2",
      "packages/server/src/queries/limited-write.ts:2",
      "packages/server/src/queries/limited-write.ts:3",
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
  "secrets-are-redacted": {
    files: {
      "packages/contracts/src/secrets/plain.ts":
        'import * as Schema from "effect/Schema";\nexport const Login = Schema.Struct({ password: Schema.String });\n',
      "packages/api/src/secrets/checked.ts":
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
      "packages/api/src/secrets/checked.ts:3",
      "packages/contracts/src/secrets/plain.ts:2",
      "packages/rpc/src/secrets/optional.ts:2",
    ],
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
      "packages/server/src/transactions/snapshot.ts":
        'const list = Effect.fnUntraced(function* () {\n  yield* Effect.all([a, b], { concurrency: 2 });\n}, snapshot);\nconst named = Effect.fn("list")(function* () {\n  yield* Effect.all([a, b], { concurrency: 2 });\n}, db.snapshot);\nconst page = db.snapshot(Effect.all([a, b], { concurrency: 2 }));\nconst one = Effect.fnUntraced(function* () {\n  yield* Effect.all([a, b], { concurrency: 1 });\n}, snapshot);\nconst other = Effect.fnUntraced(function* () {\n  yield* Effect.all([a, b], { concurrency: 2 });\n}, Effect.orDie);\n',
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
      "packages/server/src/transactions/snapshot.ts:2",
      "packages/server/src/transactions/snapshot.ts:5",
      "packages/server/src/transactions/snapshot.ts:7",
    ],
  },
};
