import { Auth } from "@louver/auth/auth";
import { AuthSecret } from "@louver/auth/auth-secret";
import type { Mails } from "@louver/auth/mails";
import { Setup } from "@louver/auth/setup";
import { Users } from "@louver/auth/users";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { AssistantWebsite } from "./assistant.ts";

export const baseUrl = "http://flags.localhost";
export const clientIpHeader = "X-Test-Ip";

const Secret = AuthSecret.layer(
  Redacted.make("a secret of 32 characters or more")
);

/** The services of an installation that sends its mails with `mails`. */
export const servicesWith = <E, R>(mails: Layer.Layer<Mails, E, R>) =>
  Layer.mergeAll(
    Auth.layer({ baseUrl, clientIpHeader }),
    Setup.layer,
    Users.layer
  ).pipe(
    Layer.provide(AssistantWebsite),
    Layer.provideMerge(mails),
    Layer.provideMerge(Secret)
  );
