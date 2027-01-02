import type { BetterAuthPlugin } from "better-auth";
import { twoFactor } from "better-auth/plugins/two-factor";
import * as Effect from "effect/Effect";

import { forgottenPasswordPlugin } from "./forgotten-password.ts";
import { oauthPlugins } from "./oauth.ts";

/**
 * Everything that Louver adds to Better Auth. `baseUrl` is the address of the app in the browser.
 * `end` ends the transaction of each request.
 *
 * Better Auth starts a session after a correct password. If the user still needs a code,
 * `twoFactor` ends that session again and stores a started sign-in, so `end` comes after it. The
 * OAuth plugins come after `end`: after a sign-in, they can fetch the description of an assistant,
 * and nobody else may wait for that.
 */
export const betterAuthPlugins = Effect.fnUntraced(function* (
  baseUrl: string,
  end: BetterAuthPlugin
) {
  const { hostname, origin } = new URL(baseUrl);

  const plugins: BetterAuthPlugin[] = [
    twoFactor({ issuer: `Louver (${hostname})` }),
    end,
    ...(yield* oauthPlugins(origin)),
    yield* forgottenPasswordPlugin(baseUrl),
  ];

  return plugins;
});
