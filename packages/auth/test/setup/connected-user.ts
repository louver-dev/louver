import { AccessTokens } from "@louver/auth/access-tokens";
import { outcomeOf } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import type * as HttpClient from "effect/http/HttpClient";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "../../src/auth-tables.ts";
import type { Tokens } from "./assistant.ts";
import { connect, requestTokens } from "./assistant.ts";
import { join, openBrowser } from "./installation.ts";
import { InstallationWithOwner } from "./node.ts";

export const Services = Layer.merge(AccessTokens.layer, AuthTables.layer).pipe(
  Layer.provideMerge(InstallationWithOwner)
);

const noToken = Redacted.make("");

export const authenticateWith = Effect.fnUntraced(function* (
  token: Redacted.Redacted
) {
  const { authenticate } = yield* AccessTokens;

  return yield* authenticate(
    Headers.fromInput({ authorization: `Bearer ${Redacted.value(token)}` })
  );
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

/** A user with an assistant that acts for them. */
export const connectUser = Effect.fnUntraced(function* (scope?: string) {
  const user = yield* join();

  const { client: assistant } = yield* openBrowser({
    origin: "https://assistant.test",
  });

  const tokens = yield* connect({ assistant, browser: user.client }, scope);

  const refresh = refreshWith(assistant, tokens);

  return { ...user, assistant, refresh, token: tokens.access_token };
});
