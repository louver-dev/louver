import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { setUpOwner, settings, startApp } from "#test/setup/app.ts";

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect("MAX_TOKEN_DAYS refuses a token that never expires", () =>
    Effect.gen(function* () {
      const app = yield* startApp({ ...settings, MAX_TOKEN_DAYS: "30" });
      const { rpc } = yield* setUpOwner(app);

      const error = yield* rpc("accessTokens.create", {
        expiresAt: Option.none(),
        limits: noLimits,
        name: NameSchema.make("laptop"),
      }).pipe(Effect.flip);

      assert.propertyVal(error, "_tag", "ExpiryTooLate");
    })
  );
});
