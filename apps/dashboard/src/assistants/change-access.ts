import { AccessTokenNotFound } from "@louver/contracts/user/access-token";
import { AssistantNotFound } from "@louver/contracts/user/assistant";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { ListAccessTokens } from "#dashboard/assistants/queries/list-access-tokens.ts";
import { ListAssistants } from "#dashboard/assistants/queries/list-assistants.ts";

/** What to load again after a change of an assistant or a token, for example in the `invalidates` of its command. */
export const staleAccess = () => [ListAccessTokens, ListAssistants];

const isGone = Schema.is(
  Schema.Union([AccessTokenNotFound, AssistantNotFound])
);

/** Runs a change of an assistant or a token, and says whether it worked. It also did for one that is already gone. */
export const changeAccess = <A, E, R>(change: Effect.Effect<A, E, R>) =>
  change.pipe(
    Effect.asVoid,
    Effect.catchIf(isGone, () => Effect.void),
    Effect.as(true),
    Effect.orElseSucceed(() => false)
  );
