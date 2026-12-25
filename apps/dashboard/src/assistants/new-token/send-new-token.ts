import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";

import { changeLayer } from "../../session/change-layer.ts";
import { ListAccessTokens } from "../queries/list-access-tokens.ts";
import { NewTokenMessage } from "./messages.ts";
import { RunCreateToken } from "./run-create-token.ts";
import { TokenDetailsSchema, TokenForm } from "./token-form.ts";

/** Creates the token. The lifetime starts when the command runs. */
export class SendNewToken extends Command.Service<SendNewToken>()(
  "assistants/SendNewToken",
  { args: TokenDetailsSchema, success: NewTokenMessage }
) {
  static readonly layer = this.toLayer(
    Effect.map(RunCreateToken, (run) =>
      Effect.fnUntraced(function* (details) {
        const now = yield* DateTime.now;
        const expiresAt = TokenForm.expiry(details, now);

        return yield* run({ expiresAt, name: details.name }).pipe(
          Effect.tap(() => Query.invalidate(ListAccessTokens)),
          Effect.map(({ secret }) => NewTokenMessage.Created({ secret })),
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
          Effect.orElseSucceed(() => NewTokenMessage.Failed())
        );
      })
    )
  ).pipe(Layer.provide(changeLayer(RunCreateToken)));
}
