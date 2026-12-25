import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";

import { SessionNews } from "../../api/session-news.ts";
import { ListAccessTokens } from "../../assistants/queries/list-access-tokens.ts";
import { ListAssistants } from "../../assistants/queries/list-assistants.ts";
import { Session } from "../../session/services/session.ts";

export const PasswordsSchema = Schema.Struct({
  current: Schema.Redacted(Schema.String),
  next: Schema.Redacted(Schema.String),
});

export const OutcomeSchema = Schema.Literals([
  "changed",
  "currentWrong",
  "tooManyAttempts",
  "unavailable",
]);

/** Changes the password of the signed-in user. A wrong current password is a result, not an error. When the session is over, the workspace leads to the sign-in. */
export class RunChangePassword extends Command.Service<RunChangePassword>()(
  "session/ChangePassword",
  { args: PasswordsSchema, success: OutcomeSchema }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { changePassword } = yield* Session;
      const { report } = yield* SessionNews;

      return (passwords) =>
        changePassword(passwords).pipe(
          Effect.andThen(Query.invalidate(ListAccessTokens, ListAssistants)),
          Effect.as("changed" as const),
          Effect.catchTags({
            Rejected: () => Effect.succeed("currentWrong" as const),
            ServerBroken: () => Effect.succeed("unavailable" as const),
            TooManyAttempts: () => Effect.succeed("tooManyAttempts" as const),
            Unauthorized: () => Effect.andThen(report, Effect.interrupt),
            Unreachable: () => Effect.succeed("unavailable" as const),
          })
        );
    })
  ).pipe(Layer.provide(Session.layer));
}
