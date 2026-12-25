import { NameSchema } from "@louver/contracts/text";
import { EmailSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import * as Router from "effect/ui/Router";

import { LouverClient } from "../../api/services/louver-client.ts";
import { IsSetUp } from "../queries/is-set-up.ts";
import { Session } from "../services/session.ts";
import { CredentialsSchema } from "./fields.ts";
import { CredentialsMessage } from "./messages.ts";

type Credentials = typeof CredentialsSchema.Type;

const SetupSchema = Schema.Struct({
  ...CredentialsSchema.fields,
  email: EmailSchema,
  name: NameSchema,
});

const decodeEmail = Schema.decodeEffect(EmailSchema);
const decodeSetup = Schema.decodeEffect(SetupSchema);

/**
 * Sends the form to the server. The address of the page has the token of a password link, and
 * the request of an assistant that sent the user here.
 */
export class SubmitCredentials extends Command.Service<SubmitCredentials>()(
  "session/SubmitCredentials",
  { args: { credentials: CredentialsSchema }, success: CredentialsMessage }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const louver = yield* LouverClient;
      const router = yield* Router.Router;
      const session = yield* Session;

      const signIn = Effect.fnUntraced(function* ({
        email,
        password,
      }: Credentials) {
        const [, search = ""] = Str.split(router.location().url, "?");

        const href = yield* session.signIn({
          email: yield* decodeEmail(email),
          password,
          search,
        });

        return CredentialsMessage.Succeeded({ href });
      });

      const setUp = Effect.fnUntraced(
        function* (credentials: Credentials) {
          const { code, email, name, password } =
            yield* decodeSetup(credentials);

          yield* louver["setup.run"]({ code, email, name, password });

          return yield* signIn(credentials);
        },
        Effect.catchTag("WrongSetupCode", () =>
          Effect.succeed(CredentialsMessage.Failed({ problem: "codeWrong" }))
        ),
        Effect.tapError(() => Query.invalidate(IsSetUp))
      );

      const setPassword = ({ password }: Credentials) =>
        session
          .setPassword({
            password,
            token: Redacted.make(Str.slice(1)(router.location().hash)),
          })
          .pipe(
            Effect.as(CredentialsMessage.Succeeded({ href: Option.none() })),
            Effect.catchTag("Rejected", () =>
              Effect.succeed(CredentialsMessage.LostLink())
            )
          );

      const submit = Effect.fnUntraced(function* (credentials: Credentials) {
        if (credentials.purpose === "password") {
          return yield* setPassword(credentials);
        }

        return yield* credentials.purpose === "setup"
          ? setUp(credentials)
          : signIn(credentials);
      });

      return ({ credentials }) =>
        submit(credentials).pipe(
          Effect.catchTags({
            Rejected: () =>
              Effect.succeed(
                CredentialsMessage.Failed({ problem: "credentialsWrong" })
              ),
            TooManyAttempts: ({ seconds }) =>
              Effect.succeed(CredentialsMessage.RequestedWait({ seconds })),
          }),
          Effect.orElseSucceed(() =>
            CredentialsMessage.Failed({ problem: "unavailable" })
          )
        );
    })
  );
}
