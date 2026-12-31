import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { signInPath } from "@louver/contracts/user/credentials";
import type { LouverDatabase } from "@louver/db/louver-database";
import { Secrets } from "@louver/server/secrets";
import type { BetterAuthPlugin } from "better-auth";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";

import type { AuthTables } from "#auth/auth-tables.ts";
import { cleanUp } from "#auth/session/clean-up.ts";
import { requestRunner } from "#auth/session/request-context.ts";
import { assistantScope } from "#auth/user/assistants.ts";

const mcpPath = "/louver/mcp";

/** The path of the document that names the resource and the place to sign in. */
export const resourceMetadataPath = `/.well-known/oauth-protected-resource${mcpPath}`;

/** The Better Auth plugins that let an assistant sign in with OAuth. An assistant has no account here. It names an address of its own, and Louver reads its name and its redirect addresses from there with `FetchHttpClient.Fetch`. The caller chooses that address, so the network of the server must refuse connections to private addresses. */
export const oauthPlugins = Effect.fnUntraced(function* (origin: string) {
  const { hash } = yield* Secrets;
  const fetch = yield* FetchHttpClient.Fetch;

  const runPromise = yield* requestRunner<AuthTables | LouverDatabase>();

  const plugins: BetterAuthPlugin[] = [
    mcp({
      consentPage: "/consent",
      disableJwtPlugin: true,
      dpop: { signingAlgorithms: [] },
      grantTypes: ["authorization_code", "refresh_token"],
      loginPage: signInPath,
      resource: `${origin}${mcpPath}`,
      scopes: [assistantScope, "offline_access"],
      storeTokens: { hash: (token) => runPromise(hash(token)) },
    }),
    cimd({
      fetchClientMetadataResource: fetch.bind(undefined),
      metadataProfile: "mcp-2026-07-28",
      metadataStaleIfError: "24h",
      onClientCreated: () => runPromise(cleanUp),
    }),
  ];

  return plugins;
});
