import type { BetterAuthPlugin } from "better-auth";
import * as Effect from "effect/Effect";

import { forgottenPasswordPlugin } from "./forgotten-password.ts";
import { oauthPlugins } from "./oauth.ts";
import { signInPlugins } from "./sign-ins.ts";

/** Everything that Louver adds to Better Auth. `baseUrl` is the address of the app in the browser. */
export const betterAuthPlugins = Effect.fnUntraced(function* (baseUrl: string) {
  const { hostname, origin } = new URL(baseUrl);

  const plugins: BetterAuthPlugin[] = [
    ...(yield* signInPlugins(hostname)),
    ...(yield* oauthPlugins(origin)),
    yield* forgottenPasswordPlugin(baseUrl),
  ];

  return plugins;
});
