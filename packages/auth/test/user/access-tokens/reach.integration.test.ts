import { assert } from "@effect/vitest";
import type { ProjectId } from "@louver/contracts/id";
import { NameSchema } from "@louver/contracts/text";
import type { AccessLimits } from "@louver/contracts/user/access-limits";
import { noLimits } from "@louver/contracts/user/access-limits";
import { Projects } from "@louver/server/projects";
import { onSqlite } from "@louver/server/test-databases";
import { createProject } from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { connect } from "#test/setup/assistant.ts";
import { Services as UserServices } from "#test/setup/connected-user.ts";
import { Owner, join, openBrowser } from "#test/setup/installation.ts";

const Services = Projects.layer.pipe(Layer.provideMerge(UserServices));

type User = Pick<Effect.Success<ReturnType<typeof join>>, "client" | "rpc">;

const only = (...projects: readonly ProjectId[]) =>
  ({ projects, readOnly: false }) satisfies AccessLimits;

const reachOf = Effect.fnUntraced(function* (
  { client: browser, rpc }: User,
  limits: AccessLimits
) {
  const { client: assistant } = yield* openBrowser();

  yield* connect({ assistant, browser }, { limits });

  const { token } = yield* rpc("accessTokens.create", {
    limits,
    expiresAt: Option.none(),
    name: NameSchema.make("A script"),
  });

  const tokens = yield* rpc("accessTokens.list", undefined);
  const assistants = yield* rpc("assistants.list", undefined);

  yield* rpc("accessTokens.delete", { accessTokenId: token.id });

  yield* Effect.forEach(
    assistants,
    ({ id: assistantId }) => rpc("assistants.disconnect", { assistantId }),
    { concurrency: 1, discard: true }
  );

  return Arr.map([...tokens, ...assistants], ({ reach }) => reach);
});

onSqlite(Services, (it) => {
  it.effect("somebody only learns about the chosen projects they can see", () =>
    Effect.gen(function* () {
      const owner = yield* Owner;
      const member = yield* join();
      const stranger = yield* join();
      const shop = yield* createProject;
      const blog = yield* createProject;
      const wiki = yield* createProject;

      yield* Effect.forEach(
        [shop.id, blog.id],
        (projectId) =>
          owner.rpc("members.set", {
            projectId,
            role: "viewer",
            userId: member.user.id,
          }),
        { concurrency: 1, discard: true }
      );

      const one = only(shop.id, wiki.id);
      const two = only(shop.id, blog.id, wiki.id);

      const reaches = yield* Effect.forEach(
        [
          reachOf(owner, one),
          reachOf(member, one),
          reachOf(member, two),
          reachOf(member, only(wiki.id)),
          reachOf(stranger, two),
          reachOf(stranger, noLimits),
        ],
        (reach) => reach,
        { concurrency: 1 }
      );

      const onlyShop = { isNameShared: false, key: shop.key, name: shop.name };

      const expected = [
        { count: 2 },
        { count: 1, only: onlyShop },
        { count: 2 },
        { count: 0 },
        { count: 0 },
        undefined,
      ];

      assert.deepStrictEqual(
        reaches,
        Arr.map(expected, (reach) => [reach, reach])
      );
    })
  );
});
