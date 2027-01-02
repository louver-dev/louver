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
      "packages/js/vite.config.ts":
        'export default {\n  build: { assetsInlineLimit: 0 },\n  lint: { rules: {\n    eqeqeq: 0,\n    "no-alert": [0],\n    "no-empty": `off`,\n    "max-params": ["error", 0],\n    "no-magic-numbers": ["error", { ignore: [0], max: 0 }],\n    ...{ curly: 0 },\n  } },\n};\nexport const shared = { "no-var": 0 };\n',
    },
    findings: [
      "lint.config.ts:2",
      "lint.config.ts:3",
      "lint.config.ts:4",
      "packages/js/vite.config.ts:4",
      "packages/js/vite.config.ts:5",
      "packages/js/vite.config.ts:6",
      "packages/js/vite.config.ts:9",
      "packages/js/vite.config.ts:12",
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
  "no-limit-on-writes": {
    files: {
      "packages/server/src/queries/limited-write.ts":
        "const { update } = db;\nconst renamed = update(flags).set(name).limit(1);\nconst gone = db.delete(flags).orderBy(flags.id);\nconst kept = db.delete(flags);\nconst few = kept.limit(1);\n",
      "packages/auth/src/queries/limited-write.ts":
        "const gone = db.delete(sessions).limit(1);\n",
      "packages/server/src/queries/chosen-rows.ts":
        "const oldest = db.select().from(flags).orderBy(flags.id).limit(1);\nconst gone = db.delete(flags).where(inArray(flags.id, oldest));\n",
    },
    findings: [
      "packages/auth/src/queries/limited-write.ts:1",
      "packages/server/src/queries/limited-write.ts:2",
      "packages/server/src/queries/limited-write.ts:3",
      "packages/server/src/queries/limited-write.ts:5",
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
  "transaction-checks-session": {
    files: {
      "packages/server/src/sessions/rights.ts":
        "const save = (projectId, needs, change) =>\n  db.transaction(\n    lock(projectId).pipe(\n      Effect.tap(() => requireRole(projectId, needs)),\n      Effect.andThen(change)\n    )\n  );\nconst clean = (change) => db.transaction(requireOwner.pipe(Effect.andThen(change)));\n",
      "packages/auth/src/sessions/user-id.ts":
        'const rename = Effect.fn("rename")((userId, name) =>\n  db.transaction(db.update(users).set({ name }).where(eq(users.id, userId)))\n);\nconst agree = Effect.fn("agree")(\n  function* ({ clientId, userId }) {\n    yield* db.insert(assistants).values({ clientId, userId });\n  },\n  (body) => body.pipe(db.transaction)\n);\nconst end = (userId) => db.transaction(Effect.all([links.revoke(userId), sessions.end()]));\nconst stop = Effect.fn("stop")(function* (userId) {\n  const session = yield* requireSession(notFound);\n  yield* db.transaction(links.revoke(userId, session));\n});\n',
      "packages/auth/src/sessions/caller.ts":
        'const rename = (input) =>\n  db.transaction(db.update(users).set(input.name).where(eq(users.id, input.userId)));\nconst leave = Effect.fn("leave")(function* (member) {\n  yield* db.delete(members).where(eq(members.userId, member.userId));\n}, (write) => db.transaction(write));\nconst save = (row) =>\n  db.transaction(Effect.gen(function* () {\n    yield* db.insert(revisions).values({ row, actorId: yield* Actor });\n  }));\nconst forget = Effect.gen(function* () {\n  const { id } = yield* CurrentUser;\n  yield* db.transaction(db.delete(drafts).where(eq(drafts.owner, id)));\n});\nconst inOrder = (change) => db.transaction(lock.pipe(Effect.andThen(change)));\nconst hide = (name) => inOrder(audit.record(events.hidden.make({ name })));\nconst alone = (change) => db.transaction(change.pipe(Effect.orDie));\nconst note = (name) => Effect.andThen(save(name), audit.record(events.shown.make({ name })));\nconst show = (name) => alone(note(name));\n',
      "packages/auth/src/sessions/log.ts":
        'const insert = Effect.fnUntraced(function* (name) {\n  yield* db.insert(groups).values({ name });\n  yield* audit.record(events.created.make({ name }));\n});\nconst create = Effect.fn("create")(function* (name) {\n  yield* insert(name);\n}, (write) => db.transaction(write));\n',
      "packages/auth/src/sessions/other-context.ts":
        "const change = (effect) =>\n  db.transaction(\n    requireOwner.pipe(\n      Effect.andThen(Effect.provideService(effect, CallerSession, Effect.void))\n    )\n  );\nconst end = (userId) => db.transaction(connections.end({ userId })).pipe(Effect.provideService(Clock, now));\nconst both = (userId) =>\n  Effect.andThen(\n    db.transaction(links.revoke(userId)),\n    Effect.provideService(mails.add(userId), Actor, userId)\n  );\nconst expire = Effect.fn(function* (userId) {\n  yield* links.revoke(userId);\n}, (body, userId) =>\n  db.transaction(body).pipe(\n    Effect.andThen(Effect.provideService(mails.add(userId), Actor, userId))\n  ));\n",
      "packages/auth/src/sessions/chosen.ts":
        "const changes = {\n  keep: (userId) => requireSession(notFound).pipe(Effect.andThen(renew(userId))),\n  remove: (userId) => erase(userId),\n};\nconst keep = (userId) => db.transaction(changes.keep(userId));\nconst remove = (userId) => db.transaction(changes.remove(userId));\nconst typed = {\n  keep: (userId) => requireSession(notFound).pipe(Effect.andThen(renew(userId))),\n  remove: (userId) => erase(userId),\n} as const satisfies Record<string, Change>;\nconst end = (userId) => db.transaction(typed.remove(userId));\nconst stay = (userId) => db.transaction(typed.keep(userId));\n",
      "packages/auth/src/sessions/current-user.ts":
        "const forget = Effect.gen(function* () {\n  const user = yield* CurrentUser;\n  yield* db.transaction(drafts.remove(user.id));\n});\nconst leave = db.transaction(Effect.andThen(CurrentUser, ({ id }) => members.remove(id)));\nconst hide = Effect.andThen(CurrentUser, ({ id }) => db.transaction(drafts.hide(id)));\nconst show = CurrentUser.pipe(Effect.flatMap(({ id }) => db.transaction(drafts.show(id))));\nconst open = CurrentUser.pipe(Effect.andThen(drafts.find), Effect.andThen((draft) => db.transaction(drafts.open(draft))));\nconst by = (id, change) => db.transaction(change).pipe(Effect.provideService(Actor, id));\nconst leaveAll = (id) => by(id, Effect.andThen(CurrentUser, (user) => members.remove(user.id)));\nconst get = CurrentUser.pipe(\n  Effect.andThen(drafts.find),\n  Effect.tapError((error) => db.transaction(metrics.count(error.code)))\n);\nconst rename = Effect.gen(function* () {\n  const { id } = yield* CurrentUser;\n  yield* db.transaction(users.rename(id)).pipe(Effect.provideService(Actor, id));\n});\n",
      "packages/auth/src/sessions/handed.ts":
        "const save = (change) => db.transaction(lock.pipe(Effect.andThen(change)));\nconst remove = (name) => save(requireOwner.pipe(Effect.andThen(erase(name))));\nconst inOrder = (change) => db.transaction(lock.pipe(Effect.andThen(change)));\nconst leave = (userId) => inOrder(members.remove(userId));\nconst alone = (change) => db.transaction(change.pipe(Effect.orDie));\nconst rename = (input) => alone(users.rename(input.userId));\nconst first = (change) => db.transaction(change);\nconst safely = (work) => first(work.pipe(Effect.orDie));\nconst stop = (userId) => safely(links.revoke(userId));\nconst own = (change) => db.transaction(change);\nconst run = (work) => own(work);\nconst purge = (name) => run(requireOwner.pipe(Effect.andThen(erase(name))));\n",
      "packages/auth/src/sessions/checked.ts":
        'const save = (projectId, needs, change) =>\n  db.transaction(\n    requireSession(() => new Forbidden({ needs })).pipe(\n      Effect.andThen(requireRole(projectId, needs)),\n      Effect.andThen(change)\n    )\n  );\nconst change = (changed, event) =>\n  db.transaction(requireSession(notFound).pipe(Effect.andThen(changed), Effect.andThen(audit.record(event))));\nconst agree = Effect.fn("agree")(\n  function* ({ clientId, userId }) {\n    yield* Effect.flatten(CallerSession);\n    yield* db.insert(assistants).values({ clientId, userId });\n  },\n  (body) => body.pipe(db.transaction)\n);\n',
      "packages/auth/src/sessions/says-who.ts":
        'const insert = Effect.fnUntraced(function* (user) {\n  yield* db.insert(users).values(user);\n  yield* audit.record(events.created.make({ userId: user.id }));\n});\nconst setUp = Effect.fn("setUp")(function* (user) {\n  return yield* db.transaction(insert(user));\n}, Effect.provideService(Actor, undefined));\nconst end = (userId) => db.transaction(connections.end({ userId })).pipe(Effect.provideService(Actor, userId));\nconst start = Effect.fn("start")(function* (code) {\n  yield* db.transaction(Effect.gen(function* () {\n    const { userId } = yield* connect(code);\n    yield* audit.record(events.connected.make({ userId })).pipe(Effect.provideService(Actor, userId));\n  }));\n});\nconst stop = (userId) => Effect.provideService(db.transaction(links.revoke(userId)), Actor, userId);\nconst keep = (code) => db.transaction(connect(code).pipe(Effect.andThen((row) => tokens.keep(row.userId))));\nconst renew = (code) => db.transaction(connect(code).pipe(Effect.andThen(({ userId }) => tokens.keep(userId))));\nconst save = (row, by) =>\n  db.transaction(Effect.gen(function* () {\n    yield* db.insert(revisions).values({ row, actorId: yield* Actor });\n  }).pipe(Effect.provideService(Actor, by)));\nconst alone = (change) => db.transaction(change.pipe(Effect.orDie));\nconst close = (userId) => alone(links.revoke(userId).pipe(Effect.provideService(Actor, userId)));\nconst copy = (code) => connect(code).pipe(Effect.andThen(({ userId }) => alone(tokens.keep(userId))));\nconst move = (code) => connect(code).pipe(Effect.andThen((row) => alone(tokens.keep(row.userId))));\nconst reset = (userId) => links.revoke(userId);\nconst leaveLink = (userId) => alone(reset(userId).pipe(Effect.provideService(Actor, userId)));\nconst gone = audit.record(events.gone.make({}));\nconst turn = (by) => gone.pipe(Effect.provideService(Actor, by), db.transaction);\nconst drop = (by) => alone(gone).pipe(Effect.provideService(Actor, by));\nconst erase = (id) => db.delete(tokens).where(eq(tokens.owner, id));\nconst clean = (old) => db.transaction(erase(old));\nconst leave = (userId) =>\n  db.transaction(requireSession(notFound).pipe(Effect.andThen(erase(userId))));\nconst agree = Effect.fn("agree")(\n  function* ({ clientId, userId }) {\n    yield* db.insert(assistants).values({ clientId, userId });\n  },\n  (body, { userId }) => body.pipe(db.transaction, Effect.provideService(Actor, userId))\n);\nconst recordedBy = (userId, change) =>\n  db.transaction(change).pipe(Effect.provideService(Actor, userId));\nconst forget = (by) => recordedBy(by, audit.record(event));\nconst noted = (by, note, change) =>\n  db.transaction(change.pipe(Effect.provideService(Actor, by), Effect.andThen(notes.save(note))));\nconst block = (by) => noted(by, "blocked", audit.record(event));\nconst asked = (work, by) => alone(work).pipe(Effect.provideService(Actor, by));\nconst quit = (by) => asked(audit.record(event), by);\nconst revoke = Effect.fn("revoke")(\n  function* ({ userId }) {\n    yield* links.revoke(userId);\n  },\n  (body) => db.transaction(body),\n  (body, { userId }) => body.pipe(Effect.provideService(Actor, userId))\n);\nconst cancel = Effect.fn("cancel")(\n  function* ({ userId }) {\n    yield* links.revoke(userId);\n  },\n  (body, { userId }) => {\n    const safe = body.pipe(Effect.orDie);\n    return db.transaction(safe).pipe(Effect.provideService(Actor, userId));\n  }\n);\n',
      "packages/server/src/sessions/app.ts":
        "const store = Effect.fnUntraced(function* (projectId, sent) {\n  yield* db.insert(attributes).values(sent);\n  yield* renew(projectId);\n});\nconst send = (projectId, sent) => db.transaction(store(projectId, sent));\n",
      "packages/auth/test/sessions/user-id.ts":
        "const end = (userId) => db.transaction(links.revoke(userId));\n",
    },
    findings: [
      "packages/server/src/sessions/rights.ts:2",
      "packages/server/src/sessions/rights.ts:8",
      "packages/auth/src/sessions/user-id.ts:2",
      "packages/auth/src/sessions/user-id.ts:8",
      "packages/auth/src/sessions/user-id.ts:10",
      "packages/auth/src/sessions/user-id.ts:13",
      "packages/auth/src/sessions/caller.ts:2",
      "packages/auth/src/sessions/caller.ts:5",
      "packages/auth/src/sessions/caller.ts:7",
      "packages/auth/src/sessions/caller.ts:12",
      "packages/auth/src/sessions/caller.ts:14",
      "packages/auth/src/sessions/caller.ts:16",
      "packages/auth/src/sessions/chosen.ts:6",
      "packages/auth/src/sessions/chosen.ts:11",
      "packages/auth/src/sessions/current-user.ts:3",
      "packages/auth/src/sessions/current-user.ts:5",
      "packages/auth/src/sessions/current-user.ts:6",
      "packages/auth/src/sessions/current-user.ts:7",
      "packages/auth/src/sessions/current-user.ts:8",
      "packages/auth/src/sessions/current-user.ts:9",
      "packages/auth/src/sessions/current-user.ts:17",
      "packages/auth/src/sessions/handed.ts:1",
      "packages/auth/src/sessions/handed.ts:3",
      "packages/auth/src/sessions/handed.ts:5",
      "packages/auth/src/sessions/handed.ts:7",
      "packages/auth/src/sessions/handed.ts:10",
      "packages/auth/src/sessions/log.ts:7",
      "packages/auth/src/sessions/other-context.ts:2",
      "packages/auth/src/sessions/other-context.ts:7",
      "packages/auth/src/sessions/other-context.ts:10",
      "packages/auth/src/sessions/other-context.ts:16",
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
