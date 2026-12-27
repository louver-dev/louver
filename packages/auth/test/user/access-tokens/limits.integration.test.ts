import { assert } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { Database } from "@louver/db/database";
import { events } from "@louver/server/audit";
import { onEachDatabase } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { Services } from "../../setup/connected-user.ts";
import { Owner, join } from "../../setup/installation.ts";

const newToken = {
  expiresAt: Option.none(),
  limits: noLimits,
  name: NameSchema.make("laptop"),
};

const readOnly = { projects: "all", readOnly: true } as const;

onEachDatabase(Services, (it) => {
  it.effect("a user changes what a token can do", () =>
    Effect.gen(function* () {
      const { select, tables } = yield* Database;
      const { auditEvents } = tables;
      const { rpc, user } = yield* join();
      const { token } = yield* rpc("accessTokens.create", newToken);
      const change = { accessTokenId: token.id, limits: readOnly };

      yield* rpc("accessTokens.limit", change);

      const recorded = yield* select({ event: auditEvents.event })
        .from(auditEvents)
        .where(eq(auditEvents.actorId, user.id))
        .orderBy(auditEvents.id);

      const limited = yield* rpc("accessTokens.list", undefined);

      assert.deepStrictEqual(limited, [{ ...token, limits: readOnly }]);

      assert.deepStrictEqual(
        recorded.at(-1)?.event,
        events["accessToken.limited"].make({
          ...change,
          userId: user.id,
          userName: user.name,
        })
      );
    })
  );

  it.effect("nobody changes the token of another user", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc } = yield* join();
      const { token } = yield* rpc("accessTokens.create", newToken);

      const limitByOwner = yield* outcomeOf(
        askOwner("accessTokens.limit", {
          accessTokenId: token.id,
          limits: readOnly,
        })
      );

      const unchanged = yield* rpc("accessTokens.list", undefined);

      assert.strictEqual(limitByOwner, "AccessTokenNotFound");

      assert.deepStrictEqual(unchanged, [token]);
    })
  );
});
