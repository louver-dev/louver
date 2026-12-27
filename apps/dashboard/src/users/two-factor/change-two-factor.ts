import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import * as UiSchema from "effect/ui/UiSchema";

import { SecretSchema } from "../../domain/session/secret.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { GetCurrentUser } from "../../session/queries/get-current-user.ts";
import { TwoFactor } from "../../session/services/two-factor.ts";
import { TwoFactorMessage } from "./messages.ts";

/** What the dialog asks the server for. `Confirm` takes the backup codes from `Start` with it, because the dialog forgets them when it closes. */
export const TwoFactorRequest = UiSchema.TaggedEnum({
  Confirm: { backupCodes: SecretSchema, code: SecretSchema },
  Renew: { password: SecretSchema },
  Start: { password: SecretSchema },
  TurnOff: { password: SecretSchema },
});

const unanswered = () => Effect.succeed(TwoFactorMessage.LostAnswer());

/** Turns two-factor authentication on or off, or makes new backup codes, and says what the dialog shows next. It goes on when the person leaves the page, so no page keeps what is not true any more. When the session is over, the workspace leads to the sign-in. */
export class ChangeTwoFactor extends Command.Service<ChangeTwoFactor>()(
  "session/ChangeTwoFactor",
  { args: { request: TwoFactorRequest }, success: TwoFactorMessage }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const twoFactor = yield* TwoFactor;
      const showChange = Query.invalidate(GetCurrentUser, ListPeople);

      const send = TwoFactorRequest.match({
        Confirm: ({ backupCodes, code }) =>
          Effect.as(
            twoFactor.confirm(code),
            TwoFactorMessage.GotBackupCodes({ backupCodes })
          ),
        Renew: ({ password }) =>
          Effect.map(twoFactor.renewBackupCodes(password), (backupCodes) =>
            TwoFactorMessage.GotBackupCodes({ backupCodes })
          ),
        Start: ({ password }) =>
          Effect.map(twoFactor.start(password), TwoFactorMessage.StartedSetup),
        TurnOff: ({ password }) =>
          Effect.as(
            twoFactor.turnOff(password),
            TwoFactorMessage.SucceededChangeTwoFactor()
          ),
      });

      return ({ request }) => {
        const wrong = Predicate.isTagged(request, "Confirm")
          ? "codeWrong"
          : "passwordWrong";

        return send(request).pipe(
          Effect.onExit(() => showChange),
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
          }),
          Effect.uninterruptible
        );
      };
    })
  ).pipe(Layer.provide(TwoFactor.layer));
}
