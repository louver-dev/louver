import * as Layer from "effect/Layer";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

import { ListAccessTokens } from "./list-access-tokens.ts";
import { ListAssistants } from "./list-assistants.ts";

/** Everything that acts for the user without a password, for the `queries` of a component. Provide `accessLayer` to it. */
export const accessQueries = {
  assistants: { args: () => ({}), query: ListAssistants },
  tokens: { args: () => ({}), query: ListAccessTokens },
};

export const accessLayer = Layer.mergeAll(
  ListAccessTokens.layer,
  ListAssistants.layer
).pipe(Layer.provide(LouverClient.layer));

/** What to load again after a change of an assistant or a token, for example in the `invalidates` of its command. */
export const staleAccess = () => [ListAccessTokens, ListAssistants];
