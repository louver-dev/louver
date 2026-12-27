import { Forbidden } from "@louver/contracts/project/access";
import type { UserId } from "@louver/contracts/user/user";
import { UserNotFound } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Audit, events } from "@louver/server/audit";
import { eq } from "drizzle-orm";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { AuthTables } from "../auth-tables.ts";
import { PasswordLinks } from "./password-links.ts";
import { UserWrites } from "./writes.ts";

/** Follows who signs in with a second factor, a code from an authenticator app. */
export class TwoFactor extends Context.Service<
  TwoFactor,
  {
    /** Records that the user turned the second factor on or off. After it is on, every browser of the user needs a code for the next sign-in. */
    readonly changed: (change: {
      readonly enabled: boolean;
      readonly userId: UserId;
    }) => Effect.Effect<void>;
    /** Records that the user made new backup codes. */
    readonly renewedBackupCodes: (userId: UserId) => Effect.Effect<void>;
    /** Lets a user who lost the authenticator app sign in with only the password again. It needs an owner, and nobody can do it for their own account. */
    readonly remove: (
      userId: UserId
    ) => Effect.Effect<void, Forbidden | UserNotFound>;
  }
>()("@louver/auth/user/two-factor/TwoFactor") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const links = yield* PasswordLinks;
      const { twoFactors, users } = yield* AuthTables;
      const { write } = yield* UserWrites;

      return TwoFactor.of({
        changed: Effect.fn("TwoFactor.changed")(({ enabled, userId }) =>
          db
            .transaction(
              Effect.gen(function* () {
                if (enabled) {
                  yield* links.revoke(userId);
                }

                yield* audit.record(
                  events["user.twoFactorSet"].make({ enabled, userId })
                );
              })
            )
            .pipe(Effect.provideService(Actor, userId))
        ),

        renewedBackupCodes: Effect.fn("TwoFactor.renewedBackupCodes")(
          (userId) =>
            db
              .transaction(
                audit.record(events["user.backupCodesRenewed"].make({ userId }))
              )
              .pipe(Effect.provideService(Actor, userId))
        ),

        remove: Effect.fn("TwoFactor.remove")((userId) =>
          write(
            Effect.gen(function* () {
              if ((yield* Actor) === userId) {
                return yield* new Forbidden({ needs: "owner" });
              }

              const [user] = yield* db
                .select({ enabled: users.twoFactorEnabled })
                .from(users)
                .where(eq(users.id, userId));

              if (user === undefined) {
                return yield* new UserNotFound({ userId });
              }

              yield* db.delete(twoFactors).where(eq(twoFactors.userId, userId));

              yield* db
                .update(users)
                .set({
                  twoFactorEnabled: false,
                  updatedAt: yield* DateTime.nowAsDate,
                })
                .where(eq(users.id, userId));

              return yield* user.enabled
                ? audit.record(
                    events["user.twoFactorSet"].make({ enabled: false, userId })
                  )
                : Effect.void;
            })
          )
        ),
      });
    })
  ).pipe(
    Layer.provide([PasswordLinks.layer, UserWrites.layer]),
    Layer.provide(AuthTables.layer)
  );
}
