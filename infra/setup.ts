import { NameSchema } from "@louver/contracts/text";
import { passwordLength } from "@louver/contracts/user/credentials";
import * as Command from "effect/cli/Command";
import * as Prompt from "effect/cli/Prompt";
import * as Console from "effect/Console";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import { failWith } from "./fail.ts";
import type { Server } from "./server.ts";
import {
  address,
  askAndSignIn,
  askEmail,
  onServer,
  signIn,
} from "./sign-in.ts";

const askName = Prompt.String({
  message: "Your name",
  validate: (name) =>
    name === "" ? Effect.fail("Enter a name") : Effect.succeed(name),
}).pipe(Prompt.map((name) => NameSchema.make(name)));

const askNewPassword = Prompt.Password({
  message: `A password with ${passwordLength.minimum} to ${passwordLength.maximum} characters`,
  validate: (password) =>
    Num.between(password.length, passwordLength)
      ? Effect.succeed(password)
      : Effect.fail(`This password has ${password.length} characters`),
});

const askCode = Prompt.Password({
  message: "The setup code from the log of the server",
});

const lifetime = { month: 30, quarter: 90, year: 365 };

const askLifetime = Prompt.Select({
  message: "When does the access token for your assistant expire?",
  choices: [
    { title: "In 90 days", value: Option.some(lifetime.quarter) },
    { title: "In 30 days", value: Option.some(lifetime.month) },
    { title: "In one year", value: Option.some(lifetime.year) },
    { title: "Never", value: Option.none<number>() },
  ],
});

const createOwner = Effect.fnUntraced(function* (server: Server) {
  const name = yield* askName;
  const email = yield* askEmail;
  const password = yield* askNewPassword;

  yield* Effect.flatMap(askCode, (code) =>
    server.call("setup.run", { code, email, name, password })
  ).pipe(
    Effect.tapErrorTag("WrongSetupCode", () =>
      Console.error("The code is wrong. The log shows the correct code again.")
    ),
    Effect.retry({ while: ({ _tag }) => _tag === "WrongSetupCode" }),
    Effect.catchTag("AlreadySetUp", () =>
      failWith(
        "This server already has a user. To sign in as that user, run the command again."
      )
    )
  );

  yield* signIn(server, { email, password });
});

const createToken = Effect.fnUntraced(function* (
  { call }: Server,
  days: Option.Option<number>
) {
  const now = yield* DateTime.now;
  const name = NameSchema.make("Assistant");

  const expiresAt = Option.map(days, (count) =>
    now.pipe(DateTime.add({ days: count }), DateTime.toDate)
  );

  return yield* call("accessTokens.create", { expiresAt, name }).pipe(
    Effect.catchTag("ExpiryTooLate", ({ latest }) =>
      call("accessTokens.create", { expiresAt: Option.some(latest), name })
    )
  );
});

/** Creates the first user of a server and an access token for an assistant. If the server has a user already, it only creates the token. */
export const setup = Command.make(
  "setup",
  { address },
  onServer(
    Effect.fnUntraced(function* (server) {
      const isSetUp = yield* server.call("setup.isDone", undefined);

      yield* isSetUp ? askAndSignIn(server) : createOwner(server);

      const days = yield* askLifetime;
      const { secret, token } = yield* createToken(server, days);

      const expiry = Option.match(token.expiresAt, {
        onNone: () => "never expires",
        onSome: (date) =>
          `expires on ${DateTime.formatIsoDateUtc(DateTime.fromDateUnsafe(date))}`,
      });

      yield* Console.log(`
Louver is ready. To connect Claude Code, run:

claude mcp add --transport http louver ${server.mcpUrl.href} --header "Authorization: Bearer ${Redacted.value(secret)}"

The token ${expiry}. Save it, because nobody can read it again.`);
    })
  )
);
