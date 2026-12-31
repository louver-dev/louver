import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";

import { Session } from "#dashboard/session/services/session.ts";

import { AskUser } from "./ask-user.ts";
import { Answer } from "./tab-session.ts";

/** Ends the session of this browser, and says who is signed in then, and since when it tries that. If the answer gets lost, it asks the server again. */
export class SignOut extends Command.Service<SignOut>()("session/SignOut", {
  args: {},
  success: Schema.Struct({ answer: Answer, startedAt: Schema.DateTimeUtc }),
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { signOut } = yield* Session;
      const ask = yield* AskUser;

      const answered = signOut.pipe(
        Effect.as(Answer.Nobody()),
        Effect.catchTag("Unauthorized", () => Effect.succeed(Answer.Nobody())),
        Effect.catch(() =>
          ask({}).pipe(
            Effect.timeoutOrElse({
              duration: "5 seconds",
              orElse: () => Effect.succeed(Answer.Silence()),
            })
          )
        )
      );

      return Effect.fnUntraced(function* () {
        const startedAt = yield* DateTime.now;
        const answer = yield* answered;

        return { answer, startedAt };
      });
    })
  ).pipe(Layer.provide([AskUser.layer, Session.layer]));
}
