import { assert } from "@effect/vitest";
import { Audit, events } from "@louver/server/audit";
import { onSqlite } from "@louver/server/test-databases";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";

import { AuthTables } from "#auth/auth-tables.ts";
import { savedAccess } from "#test/setup/endings.ts";
import { Owner, installationWith, password } from "#test/setup/installation.ts";
import { Server } from "#test/setup/node.ts";
import { joinWithAuthenticator } from "#test/setup/two-factor.ts";

const isNewCodes = Schema.is(events["user.backupCodesRenewed"]);

onSqlite(AuthTables.layer, (it) => {
  it.effect(
    "a shutdown ends a change whose client left, and saves nothing of it",
    () =>
      Effect.gen(function* () {
        const scope = yield* Effect.flatMap(Effect.scope, Scope.fork);
        const isHeld = yield* Deferred.make();

        const HeldLog = Layer.succeed(Audit, {
          record: (event) =>
            isNewCodes(event)
              ? Deferred.succeed(isHeld, undefined).pipe(
                  Effect.andThen(Effect.never)
                )
              : Effect.void,
        });

        const installation = yield* Owner.layer.pipe(
          Layer.provideMerge(installationWith(Server)),
          Layer.provide(HeldLog),
          Layer.buildWithScope(scope)
        );

        const user = yield* joinWithAuthenticator.pipe(
          Effect.provide(installation)
        );

        const before = yield* savedAccess;

        const request = yield* user
          .post("/two-factor/generate-backup-codes", {
            password: Redacted.value(password),
          })
          .pipe(Effect.forkChild);

        yield* Deferred.await(isHeld);

        yield* Fiber.interrupt(request);

        yield* Scope.close(scope, Exit.void);

        const after = yield* savedAccess;

        assert.deepStrictEqual(after, before);
      })
  );
});
