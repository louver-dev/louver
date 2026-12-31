import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Command from "effect/ui/Command";
import * as UiSchema from "effect/ui/UiSchema";

import { SecretSchema } from "#dashboard/domain/session/secret.ts";
import { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import { ListUsers } from "#dashboard/projects/queries/project/list-users.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";
import { TwoFactor } from "#dashboard/session/services/two-factor.ts";
import { takeBackUnseen, tellUnsaved } from "#dashboard/session/take-back.ts";

import { TwoFactorMessage } from "./messages.ts";

/** What the dialog asks the server for. `Confirm` takes the backup codes from `Start` with it, because the dialog forgets them when it closes. */
export const TwoFactorRequest = UiSchema.TaggedEnum({
  Confirm: { backupCodes: SecretSchema, code: SecretSchema },
  Renew: { password: SecretSchema },
  Start: { password: SecretSchema },
  TurnOff: { password: SecretSchema },
});

const sayUnseen = <A, E, R>(change: Effect.Effect<A, E, R>) =>
  takeBackUnseen(change, () => ({ thing: "backupCodes" }));

const unanswered = () => Effect.succeed(TwoFactorMessage.LostAnswer());

/** Turns two-factor authentication on or off, or makes new backup codes, and says what the dialog shows next. Everything but `Start` goes on when the person leaves the page. When the session is over, the workspace leads to the sign-in. */
export class ChangeTwoFactor extends Command.Service<ChangeTwoFactor>()(
  "session/ChangeTwoFactor",
  {
    args: { request: TwoFactorRequest },
    invalidates: () => [GetCurrentUser, ListPeople, ListUsers],
    success: TwoFactorMessage,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const twoFactor = yield* TwoFactor;

      const send = TwoFactorRequest.match({
        Confirm: ({ backupCodes, code }) =>
          twoFactor
            .confirm(code)
            .pipe(
              Effect.as(TwoFactorMessage.GotBackupCodes({ backupCodes })),
              sayUnseen
            ),
        Renew: ({ password }) =>
          twoFactor.renewBackupCodes(password).pipe(
            Effect.map((backupCodes) =>
              TwoFactorMessage.GotBackupCodes({ backupCodes })
            ),
            sayUnseen
          ),
        Start: ({ password }) =>
          Effect.map(twoFactor.start(password), TwoFactorMessage.StartedSetup),
        TurnOff: ({ password }) =>
          twoFactor
            .turnOff(password)
            .pipe(
              Effect.as(TwoFactorMessage.SucceededChangeTwoFactor()),
              tellUnsaved
            ),
      });

      return ({ request }) => {
        const wrong = Predicate.isTagged(request, "Confirm")
          ? "codeWrong"
          : "passwordWrong";

        return send(request).pipe(
          Effect.catchTags({
            Rejected: ({ reason }) =>
              Effect.succeed(
                reason === "changed"
                  ? TwoFactorMessage.SucceededChangeTwoFactor()
                  : TwoFactorMessage.FailedChangeTwoFactor({
                      problem: reason === undefined ? wrong : "tooManyAttempts",
                    })
              ),
            ServerBroken: unanswered,
            TooManyAttempts: () =>
              Effect.succeed(
                TwoFactorMessage.FailedChangeTwoFactor({
                  problem: "tooManyAttempts",
                })
              ),
            Unauthorized: () => Effect.interrupt,
            Unreachable: unanswered,
          })
        );
      };
    })
  ).pipe(Layer.provide(TwoFactor.layer));
}
