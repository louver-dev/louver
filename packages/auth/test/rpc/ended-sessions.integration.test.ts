import { assert } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { noLimits } from "@louver/contracts/user/access-limits";
import { AssistantIdSchema } from "@louver/contracts/user/assistant";
import { Overtaking, overtake } from "@louver/db/test-overtake";
import { onSqlite } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { connect } from "#test/setup/assistant.ts";
import { endingsOf, savedAccess } from "#test/setup/endings.ts";
import { join, newUser, openBrowser } from "#test/setup/installation.ts";
import { Services, assistantsOf } from "#test/setup/user/connected-user.ts";

const readOnly = { projects: "all", readOnly: true } as const;

const changesOf = Effect.fnUntraced(function* ({
  client: browser,
  rpc,
}: Effect.Success<ReturnType<typeof join>>) {
  const { client: assistant } = yield* openBrowser();
  const { user: other } = yield* join();
  const somebody = yield* newUser;
  const { name } = somebody;
  const userId = other.id;
  const key = EntityKeySchema.make(`p${userId}`);
  const { id: projectId } = yield* rpc("projects.create", { key, name });

  const { id: environmentId } = yield* rpc("environments.create", {
    key: EntityKeySchema.make("live"),
    name,
    projectId,
  });

  const { token } = yield* rpc("accessTokens.create", {
    expiresAt: Option.none(),
    limits: readOnly,
    name,
  });

  yield* connect({ assistant, browser }, { limits: readOnly });

  const [connected] = yield* assistantsOf(rpc);

  const assistantId = connected?.id ?? AssistantIdSchema.make("none");

  return {
    "access token": rpc("accessTokens.create", {
      expiresAt: Option.none(),
      limits: noLimits,
      name,
    }).pipe(outcomeOf),
    "data of somebody else": rpc("userData.load", { userId }).pipe(outcomeOf),
    "deletion of an access token": rpc("accessTokens.delete", {
      accessTokenId: token.id,
    }).pipe(outcomeOf),
    "end of an assistant": rpc("assistants.disconnect", {
      assistantId,
    }).pipe(outcomeOf),
    "limits of an access token": rpc("accessTokens.limit", {
      accessTokenId: token.id,
      limits: noLimits,
    }).pipe(outcomeOf),
    "limits of an assistant": rpc("assistants.limit", {
      assistantId,
      limits: noLimits,
    }).pipe(outcomeOf),
    "link for a password": rpc("users.createPasswordLink", {
      language: "en",
      userId,
    }).pipe(outcomeOf),
    "name of the user": rpc("users.rename", { name }).pipe(outcomeOf),
    "other project": rpc("projects.create", {
      key: EntityKeySchema.make(`q${userId}`),
      name,
    }).pipe(outcomeOf),
    "role in a project": rpc("members.set", {
      role: "admin",
      projectId,
      userId,
    }).pipe(outcomeOf),
    "SDK key": rpc("sdkKeys.create", {
      kind: "server",
      environmentId,
      name,
      projectId,
    }).pipe(outcomeOf),
    "time of the audit log": rpc("auditLog.setTimes", {
      signIns: "forever",
    }).pipe(outcomeOf),
    user: rpc("users.create", {
      ...somebody,
      language: "en",
      owner: true,
    }).pipe(outcomeOf),
  };
});

onSqlite(Services.pipe(Layer.provideMerge(Overtaking)), (it) => {
  const refuses = Effect.fnUntraced(function* (
    what: keyof Effect.Success<ReturnType<typeof changesOf>>,
    way: keyof Effect.Success<ReturnType<typeof endingsOf>>
  ) {
    const user = yield* join("owner");
    const { [what]: change } = yield* changesOf(user);
    const endings = yield* endingsOf(user);

    const [outcome, saved] = yield* overtake({
      before: "transaction",
      first: change,
      second: Effect.andThen(endings[way], savedAccess),
    });

    const after = yield* savedAccess;

    assert.strictEqual(outcome, "Unauthorized");

    assert.deepStrictEqual(after, saved);
  });

  it.effect.each([
    "expiry",
    "newPassword",
    "passwordLink",
    "removal",
    "revocation",
    "signOut",
    "twoFactor",
  ] as const)(
    "a session that ended through %s creates no access token",
    (way) => refuses("access token", way)
  );

  it.effect.each([
    "data of somebody else",
    "deletion of an access token",
    "end of an assistant",
    "limits of an access token",
    "limits of an assistant",
    "link for a password",
    "name of the user",
    "other project",
    "role in a project",
    "SDK key",
    "time of the audit log",
    "user",
  ] as const)("a session that ended saves no %s", (what) =>
    refuses(what, "signOut")
  );
});
