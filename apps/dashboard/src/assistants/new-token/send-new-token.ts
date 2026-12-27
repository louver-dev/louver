import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";

import { changeLayer } from "../../session/change-layer.ts";
import { takeBackUnseen } from "../../session/take-back.ts";
import { ListAccessTokens } from "../queries/list-access-tokens.ts";
import { RunDeleteToken } from "../removal/run-delete-token.ts";
import { NewTokenMessage } from "./messages.ts";
import { RunCreateToken } from "./run-create-token.ts";
import { TokenDetailsSchema, TokenForm } from "./token-form.ts";

/** Creates the token. The lifetime starts when the command runs. If the person leaves before the secret is there, it deletes the token again. */
export class SendNewToken extends Command.Service<SendNewToken>()(
  "assistants/SendNewToken",
  { args: TokenDetailsSchema, success: NewTokenMessage }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const create = yield* RunCreateToken;
      const remove = yield* RunDeleteToken;
      const reload = Query.invalidate(ListAccessTokens);

      return Effect.fnUntraced(function* (details) {
        const { limits, name: newName } = details;
        const now = yield* DateTime.now;
        const expiresAt = TokenForm.expiry(details, now);

        return yield* takeBackUnseen(
          Effect.tap(create({ expiresAt, limits, name: newName }), reload),
          ({ token: { id, name } }) => ({
            name,
            takeBack: Effect.andThen(remove({ accessTokenId: id }), reload),
            thing: "token",
          })
        ).pipe(
          Effect.map(({ secret }) =>
            NewTokenMessage.SucceededSendNewToken({ secret })
          ),
          Effect.catchTag("ExpiryTooLate", ({ latest }) =>
            Effect.succeed(
              NewTokenMessage.FoundLimit({
                latest,
                days: now.pipe(
                  DateTime.distance(DateTime.fromDateUnsafe(latest)),
                  Duration.toDays,
                  Math.floor
                ),
              })
            )
          ),
          Effect.orElseSucceed(() => NewTokenMessage.FailedSendNewToken())
        );
      });
    })
  ).pipe(
    Layer.provide([changeLayer(RunCreateToken), changeLayer(RunDeleteToken)])
  );
}
