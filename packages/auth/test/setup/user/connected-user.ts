import { Authentication } from "@louver/auth/authentication";
import { outcomeOf } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import type * as HttpClient from "effect/http/HttpClient";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";
import { AccessTokens } from "#auth/user/access-tokens.ts";
import type { Consent, Tokens } from "#test/setup/assistant.ts";
import { connect, requestTokens } from "#test/setup/assistant.ts";
import { join, openBrowser } from "#test/setup/installation.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";

/** Everything that handles the tokens of a user. */
export const TokenServices = Layer.merge(
  AccessTokens.layer,
  Authentication.layer
);

export const Services = Layer.merge(TokenServices, AuthTables.layer).pipe(
  Layer.provideMerge(InstallationWithOwner)
);

const noToken = Redacted.make("");

export const authenticateWith = Effect.fnUntraced(function* (
  token: Redacted.Redacted
) {
  const { authenticate } = yield* Authentication;

  const { user } = yield* authenticate(
    Headers.fromInput({ authorization: `Bearer ${Redacted.value(token)}` })
  );

  return user;
});

export const outcomeWith = (token: Redacted.Redacted) =>
  authenticateWith(token).pipe(outcomeOf);

export const refreshWith = (
  assistant: HttpClient.HttpClient,
  { refresh_token: token = noToken }: typeof Tokens.Type
) =>
  requestTokens(assistant, {
    grant_type: "refresh_token",
    refresh_token: Redacted.value(token),
  });

const everything = { query: "", rows: 50 };

/** The access tokens that a user sees in their list. */
export const tokensOf = (rpc: Effect.Success<ReturnType<typeof join>>["rpc"]) =>
  Effect.map(rpc("accessTokens.page", everything), (answer) =>
    "rows" in answer ? answer.rows : []
  );

/** The assistants that a user sees in their list. */
export const assistantsOf = (
  rpc: Effect.Success<ReturnType<typeof join>>["rpc"]
) =>
  Effect.map(rpc("assistants.page", everything), (answer) =>
    "rows" in answer ? answer.rows : []
  );

/** A user with an assistant that acts for them. */
export const connectUser = Effect.fnUntraced(function* (consent?: Consent) {
  const user = yield* join();

  const { client: assistant } = yield* openBrowser({
    origin: "https://assistant.test",
  });

  const tokens = yield* connect({ assistant, browser: user.client }, consent);

  const refresh = refreshWith(assistant, tokens);

  return { ...user, assistant, refresh, token: tokens.access_token };
});
