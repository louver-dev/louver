import { NewNameSchema } from "@louver/contracts/new-text";
import { EmailSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import * as Router from "effect/ui/Router";

import { asChange } from "#dashboard/api/server-error-news.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { plainCode } from "#dashboard/domain/session/app-code.ts";
import { IsSetUp } from "#dashboard/session/queries/is-set-up.ts";
import { Session } from "#dashboard/session/services/session.ts";

import { CredentialsSchema } from "./fields.ts";
import { CredentialsMessage } from "./messages.ts";
import { NextPage } from "./next-page.ts";

type Credentials = typeof CredentialsSchema.Type;

const PersonSchema = Schema.Struct({ email: EmailSchema, name: NewNameSchema });

const decodeEmail = Schema.decodeEffect(EmailSchema);
const decodePerson = Schema.decodeEffect(PersonSchema);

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
      const loadNextPage = yield* NextPage;
      const router = yield* Router.Router;
      const session = yield* Session;

      const admit = Effect.fnUntraced(function* <E>(
        ask: (query: string) => Effect.Effect<Option.Option<string>, E>
      ) {
        const [, query = ""] = Str.split(router.location().url, "?");

        const nextPage = yield* Effect.forkChild(loadNextPage);

        const href = yield* ask(query);

        return CredentialsMessage.SucceededSubmitCredentials({
          href: Option.isSome(href) ? href : yield* Fiber.join(nextPage),
        });
      });

      const signIn = ({ email, password }: Credentials) =>
        decodeEmail(email).pipe(
          Effect.flatMap((address) =>
            admit((query) =>
              session.signIn({ email: address, password, query })
            )
          )
        );

      const askForLink = ({ email }: Credentials) =>
        decodeEmail(email).pipe(
          Effect.flatMap(session.askForLink),
          Effect.map((isMailed) =>
            CredentialsMessage.AskedForLink({ email, isMailed })
          )
        );

      const enterCode = (
        { code, isTrusted }: Credentials,
        kind: "app" | "backup"
      ) =>
        admit((query) =>
          session.enterCode({ code: plainCode(code), isTrusted, kind, query })
        ).pipe(
          Effect.catchTag("Rejected", ({ reason }) =>
            Effect.succeed(
              CredentialsMessage.FailedSubmitCredentials({
                problem:
                  reason === undefined
                    ? (`${kind}Wrong` as const)
                    : (
                        {
                          changed: "over",
                          locked: "locked",
                          "sign-in-over": "over",
                        } as const
                      )[reason],
              })
            )
          )
        );

      const setUp = Effect.fnUntraced(
        function* (credentials: Credentials) {
          const { code, password } = credentials;
          const { email, name } = yield* decodePerson(credentials);

          yield* louver["setup.run"]({ code, email, name, password }).pipe(
            asChange
          );

          return yield* signIn(credentials);
        },
        Effect.catchTag("WrongSetupCode", () =>
          Effect.succeed(
            CredentialsMessage.FailedSubmitCredentials({ problem: "codeWrong" })
          )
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
            Effect.as(
              CredentialsMessage.SucceededSubmitCredentials({
                href: Option.none(),
              })
            ),
            Effect.catchTag("Rejected", () =>
              Effect.succeed(CredentialsMessage.LostLink())
            )
          );

      const submit = (credentials: Credentials) =>
        Match.value(credentials.step).pipe(
          Match.when("app-code", () => enterCode(credentials, "app")),
          Match.when("backup-code", () => enterCode(credentials, "backup")),
          Match.when("forgotten", () => askForLink(credentials)),
          Match.when("password", () => setPassword(credentials)),
          Match.when("setup", () => setUp(credentials)),
          Match.when("sign-in", () => signIn(credentials)),
          Match.exhaustive
        );

      return ({ credentials }) =>
        submit(credentials).pipe(
          Effect.catchTags({
            CodeNeeded: () =>
              Effect.succeed(
                CredentialsMessage.WentToStep({ step: "app-code" })
              ),
            Rejected: () =>
              Effect.succeed(
                CredentialsMessage.FailedSubmitCredentials({
                  problem: "credentialsWrong",
                })
              ),
            TooManyAttempts: ({ seconds }) =>
              Effect.succeed(CredentialsMessage.RequestedWait({ seconds })),
          }),
          Effect.orElseSucceed(() =>
            CredentialsMessage.FailedSubmitCredentials({
              problem: "unavailable",
            })
          )
        );
    })
  );
}
