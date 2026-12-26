import { AccessTokenNotFound } from "@louver/contracts/user/access-token";
import { AssistantNotFound } from "@louver/contracts/user/assistant";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Query from "effect/ui/Query";

import { ListAccessTokens } from "./queries/list-access-tokens.ts";
import { ListAssistants } from "./queries/list-assistants.ts";

const isGone = Schema.is(
  Schema.Union([AccessTokenNotFound, AssistantNotFound])
);

/** Runs a change of an assistant or a token, loads the lists again, and says whether it worked. An assistant or a token that is already gone leaves the list. */
export const changeAccess = <A, E, R>(change: Effect.Effect<A, E, R>) =>
  change.pipe(
    Effect.asVoid,
    Effect.catchIf(isGone, () => Effect.void),
    Effect.andThen(Query.invalidate(ListAccessTokens, ListAssistants)),
    Effect.as(true),
    Effect.orElseSucceed(() => false)
  );
