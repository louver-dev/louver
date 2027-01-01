import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { EmailSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import {
  openBrowser,
  password,
  setUpOwner,
  signIn,
  startApp,
} from "#test/setup/app.ts";
import { openSession } from "#test/setup/assistant.ts";

const startWithEditor = Effect.gen(function* () {
  const app = yield* startApp();
  const { href } = app;
  const { rpc } = yield* setUpOwner(app);
  const bob = yield* openBrowser(href);

  const { id: projectId } = yield* rpc("projects.create", {
    key: EntityKeySchema.make("shop"),
    name: NameSchema.make("The shop"),
  });

  const { link, user } = yield* rpc("users.create", {
    email: EmailSchema.make("bob@example.com"),
    language: "en",
    name: NameSchema.make("Bob"),
    owner: false,
  });

  yield* rpc("members.add", { projectId, role: "editor", userId: user.id });

  yield* bob.post("/louver/auth/reset-password", {
    newPassword: Redacted.value(password),
    token: Redacted.value(link.token),
  });

  yield* signIn(bob, user);

  const connect = Effect.fnUntraced(function* () {
    const { secret, token } = yield* bob.rpc("accessTokens.create", {
      expiresAt: Option.none(),
      limits: noLimits,
      name: NameSchema.make("The assistant"),
    });

    const { createFlag } = yield* openSession(href, secret);

    return { createFlag, token };
  });

  return { bob, connect, projectId, rpc, user };
});

it.live(
  "a connected assistant loses and gets a right together with its user",
  () =>
    Effect.gen(function* () {
      const { bob, connect, projectId, rpc, user } = yield* startWithEditor;
      const limited = yield* connect();
      const other = yield* connect();

      const limit = (readOnly: boolean) =>
        bob.rpc("accessTokens.limit", {
          accessTokenId: limited.token.id,
          limits: { projects: [projectId], readOnly },
        });

      const makeBob = (role: "editor" | "viewer") =>
        rpc("members.set", { projectId, role, userId: user.id });

      const beforeLimits = yield* limited.createFlag("one");

      yield* limit(true);

      const withLimits = yield* limited.createFlag("two");

      yield* limit(false);

      const afterLimits = yield* limited.createFlag("three");

      yield* makeBob("viewer");

      const asViewer = yield* other.createFlag("four");

      yield* makeBob("editor");

      const asEditor = yield* other.createFlag("five");
      const { total } = yield* rpc("flags.count", { projectId });

      assert.deepStrictEqual(
        [beforeLimits, afterLimits, asEditor, total],
        ["created", "created", "created", 3]
      );

      assert.include(withLimits, 'This needs the role "editor"');

      assert.strictEqual(asViewer, withLimits);
    }).pipe(Effect.scoped, Effect.provide(NodeHttpClient.layerUndici))
);
