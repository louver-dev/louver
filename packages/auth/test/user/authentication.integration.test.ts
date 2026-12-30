import { assert } from "@effect/vitest";
import { Authentication } from "@louver/auth/authentication";
import { NameSchema } from "@louver/contracts/text";
import type { AccessLimits } from "@louver/contracts/user/access-limits";
import { noLimits } from "@louver/contracts/user/access-limits";
import { Projects } from "@louver/server/projects";
import { onEachDatabase } from "@louver/server/test-databases";
import { createProject } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import { connect } from "#test/setup/assistant.ts";
import { Services as UserServices } from "#test/setup/connected-user.ts";
import { Owner, join, openBrowser } from "#test/setup/installation.ts";

const Services = Projects.layer.pipe(Layer.provideMerge(UserServices));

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

const rolesWith = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const { authenticate } = yield* Authentication;

  const { roles } = yield* authenticate(
    Headers.fromInput({ authorization: `Bearer ${Redacted.value(token)}` })
  );

  return yield* roles;
});

onEachDatabase(Services, (it) => {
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
