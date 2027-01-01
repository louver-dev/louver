import { assert } from "@effect/vitest";
import { Authentication } from "@louver/auth/authentication";
import { NameSchema } from "@louver/contracts/text";
import type { AccessLimits } from "@louver/contracts/user/access-limits";
import { noLimits } from "@louver/contracts/user/access-limits";
import { Database } from "@louver/db/database";
import { Overtaking, overtake } from "@louver/db/test-overtake";
import { Access } from "@louver/server/access";
import { Projects } from "@louver/server/projects";
import { onSqlite } from "@louver/server/test-databases";
import { createProject, outcomeOf } from "@louver/server/test-shop";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";
import { connect } from "#test/setup/assistant.ts";
import { Services as UserServices } from "#test/setup/connected-user.ts";
import { Owner, join, openBrowser } from "#test/setup/installation.ts";

const Services = Projects.layer.pipe(
  Layer.provideMerge(UserServices),
  Layer.provideMerge(Overtaking)
);

type User = Effect.Success<ReturnType<typeof join>>;

const tokenOf = Effect.fnUntraced(function* (
  { client: browser, rpc }: Pick<User, "client" | "rpc">,
  kind: "access token" | "assistant",
  limits: AccessLimits
) {
  if (kind === "assistant") {
    const { client: assistant } = yield* openBrowser();
    const tokens = yield* connect({ assistant, browser }, { limits });

    return tokens.access_token;
  }

  const { secret } = yield* rpc("accessTokens.create", {
    limits,
    expiresAt: Option.none(),
    name: NameSchema.make("A script"),
  });

  return secret;
});

const accessWith = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const { authenticate } = yield* Authentication;

  return yield* authenticate(
    Headers.fromInput({ authorization: `Bearer ${Redacted.value(token)}` })
  );
});

const rolesWith = (token: Redacted.Redacted) =>
  token.pipe(
    accessWith,
    Effect.flatMap(({ roles }) => roles)
  );

onSqlite(Services, (it) => {
  it.effect.each(["access token", "assistant"] as const)(
    "the limits of an %s lower the roles of its user",
    (kind) =>
      Effect.gen(function* () {
        const { rpc: askOwner } = yield* Owner;
        const user = yield* join();
        const shop = yield* createProject;
        const blog = yield* createProject;
        const wiki = yield* createProject;
        const userId = user.user.id;

        yield* askOwner("members.set", {
          projectId: shop.id,
          role: "editor",
          userId,
        });

        yield* askOwner("members.set", {
          projectId: blog.id,
          role: "viewer",
          userId,
        });

        const rolesWithin = (limits: AccessLimits) =>
          Effect.flatMap(tokenOf(user, kind, limits), rolesWith);

        const all = yield* rolesWithin(noLimits);

        const reading = yield* rolesWithin({ projects: "all", readOnly: true });

        const some = yield* rolesWithin({
          projects: [shop.id, wiki.id],
          readOnly: false,
        });

        assert.deepStrictEqual(
          all,
          new Map([
            [shop.id, "editor"],
            [blog.id, "viewer"],
          ])
        );

        assert.deepStrictEqual(
          reading,
          new Map([
            [shop.id, "viewer"],
            [blog.id, "viewer"],
          ])
        );

        assert.deepStrictEqual(some, new Map([[shop.id, "editor"]]));
      })
  );

  it.effect("a change of the limits counts for the token at once", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const user = yield* join();
      const { rpc } = user;
      const { id: projectId } = yield* createProject;
      const limits = { projects: "all", readOnly: true } as const;

      yield* askOwner("members.set", {
        projectId,
        role: "editor",
        userId: user.user.id,
      });

      const script = yield* tokenOf(user, "access token", noLimits);
      const assistant = yield* tokenOf(user, "assistant", noLimits);

      const roles = Effect.forEach([script, assistant], rolesWith, {
        concurrency: 1,
      });

      const before = yield* roles;
      const [token] = yield* rpc("accessTokens.list", undefined);
      const [connected] = yield* rpc("assistants.list", undefined);

      assert.isDefined(token);

      assert.isDefined(connected);

      yield* rpc("accessTokens.limit", { limits, accessTokenId: token.id });

      yield* rpc("assistants.limit", { limits, assistantId: connected.id });

      const after = yield* roles;
      const editor = new Map([[projectId, "editor" as const]]);
      const viewer = new Map([[projectId, "viewer" as const]]);

      assert.deepStrictEqual(before, [editor, editor]);

      assert.deepStrictEqual(after, [viewer, viewer]);
    })
  );

  it.effect.each([
    ["access token", "deleted", "ProjectNotFound"],
    ["access token", "limited", "Forbidden"],
    ["assistant", "deleted", "ProjectNotFound"],
    ["assistant", "limited", "Forbidden"],
  ] as const)(
    "a request with an %s that is %s meanwhile changes nothing",
    ([kind, change, expected]) =>
      Effect.gen(function* () {
        const db = yield* Database;
        const { accessTokens, assistants } = yield* AuthTables;
        const projects = yield* Projects;
        const { rpc: askOwner } = yield* Owner;
        const user = yield* join();
        const userId = user.user.id;
        const { id: projectId, name } = yield* createProject;
        const limits = { projects: "all", readOnly: true } as const;

        yield* askOwner("members.set", {
          role: "admin",
          projectId,
          userId,
        });

        const token = yield* tokenOf(user, kind, noLimits);
        const { roles } = yield* accessWith(token);

        const table = { "access token": accessTokens, assistant: assistants }[
          kind
        ];

        const isOfUser = eq(table.userId, userId);

        const changes = {
          deleted: db.delete(table).where(isOfUser),
          limited: db.update(table).set({ limits }).where(isOfUser),
        };

        const [outcome] = yield* overtake({
          before: "transaction",
          first: projects
            .rename({ name: NameSchema.make("New"), projectId })
            .pipe(Effect.provideService(Access, { roles }), outcomeOf),
          second: changes[change],
        });

        const all = yield* projects.list;

        const saved = Arr.findFirst(all, ({ id }) => id === projectId);

        assert.strictEqual(outcome, expected);

        assert.strictEqual(Option.getOrThrow(saved).name, name);
      })
  );

  it.effect("a token of an owner with limits is no owner", () =>
    Effect.gen(function* () {
      const owner = yield* Owner;
      const shop = yield* createProject;

      const rolesWithin = (limits: AccessLimits) =>
        Effect.flatMap(tokenOf(owner, "access token", limits), rolesWith);

      const reads = yield* tokenOf(owner, "access token", {
        projects: "all",
        readOnly: true,
      });

      const later = yield* createProject;
      const reading = yield* rolesWith(reads);

      const withoutLimits = yield* rolesWithin(noLimits);

      const withinShop = yield* rolesWithin({
        projects: [shop.id],
        readOnly: false,
      });

      assert.strictEqual(withoutLimits, "everything");

      assert.deepStrictEqual(withinShop, new Map([[shop.id, "admin"]]));

      assert(reading !== "everything");

      assert.strictEqual(reading.get(later.id), "viewer");

      assert.deepStrictEqual(new Set(reading.values()), new Set(["viewer"]));
    })
  );
});
