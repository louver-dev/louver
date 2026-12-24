import { ServerAddressSchema } from "@louver/contracts/server-address";
import { EmailSchema } from "@louver/contracts/user/user";
import * as Argument from "effect/cli/Argument";
import * as Prompt from "effect/cli/Prompt";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Schema from "effect/Schema";

import { failWith } from "./fail.ts";
import type { Credentials, Server } from "./server.ts";
import { connectTo } from "./server.ts";

export const address = Argument.String("address").pipe(
  Argument.withDescription("The address of your Louver server"),
  Argument.withSchema(ServerAddressSchema),
  Argument.withDefault(new URL("http://localhost:8080"))
);

/** Connects to the server at `url`. The server must have the same address in its settings, because assistants connect to that one. */
export const connect = (url: URL) =>
  connectTo(url).pipe(
    Effect.catch(() =>
      failWith(
        `No Louver server answers at ${url.origin}. Make sure that it runs, and that the address is correct.`
      )
    ),
    Effect.tap(({ mcpUrl }) =>
      mcpUrl.origin === url.origin
        ? Effect.void
        : failWith(
            `This server has the address ${mcpUrl.origin} in its settings. Use that address, or start the server with APP_URL=${url.origin}.`
          )
    )
  );

const decodeEmail = Schema.decodeEffect(EmailSchema);

export const askEmail = Prompt.String({
  message: "Your email address",
  validate: (email) =>
    Effect.mapError(
      decodeEmail(email),
      () => "Enter an email address, for example ada@example.com"
    ),
}).pipe(Prompt.map((email) => EmailSchema.make(email)));

const reasons = new Map<number, string>([
  [
    HttpStatus.fromLiteral("Unauthorized"),
    "The email address or the password is wrong.",
  ],
  [
    HttpStatus.fromLiteral("TooManyRequests"),
    "Too many sign-ins in a short time. Wait ten seconds, and run the command again.",
  ],
]);

export const signIn = Effect.fnUntraced(function* (
  server: Server,
  credentials: Credentials
) {
  const status = yield* server.signIn(credentials);

  yield* status === HttpStatus.fromLiteral("OK")
    ? Effect.void
    : failWith(
        reasons.get(status) ?? `The sign-in failed with the status ${status}.`
      );
});

/** Asks for the email address and the password, and signs in. */
export const askAndSignIn = Effect.fnUntraced(function* (server: Server) {
  const email = yield* askEmail;
  const password = yield* Prompt.Password({ message: "Your password" });

  yield* signIn(server, { email, password });
});
