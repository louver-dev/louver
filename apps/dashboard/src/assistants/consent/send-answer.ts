import { AccessLimitsSchema } from "@louver/contracts/user/access-limits";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Router from "effect/ui/Router";

import { Consent } from "#dashboard/assistants/services/consent.ts";

import { AnswerMessage } from "./messages.ts";

/** Sends the answer of the user, with the request in the address of the page. Without `limits` the user refuses. */
export class SendAnswer extends Command.Service<SendAnswer>()(
  "assistants/SendAnswer",
  {
    args: { limits: Schema.Option(AccessLimitsSchema) },
    success: AnswerMessage,
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const consent = yield* Consent;
      const router = yield* Router.Router;

      return ({ limits }) => {
        const [, query = ""] = Str.split(router.location().url, "?");

        return consent.answer({ limits, query }).pipe(
          Effect.map((href) =>
            AnswerMessage.SucceededSendAnswer({
              href,
              isAllowed: Option.isSome(limits),
            })
          ),
          Effect.catchTags({
            Rejected: () => Effect.succeed(AnswerMessage.LostRequest()),
            Unauthorized: () => Effect.succeed(AnswerMessage.LostSession()),
          }),
          Effect.orElseSucceed(() => AnswerMessage.FailedSendAnswer())
        );
      };
    })
  );
}
