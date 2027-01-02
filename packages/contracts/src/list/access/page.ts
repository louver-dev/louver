import { distinctNames } from "#contracts/list/distinct-names.ts";
import { firstFound, onlyNames } from "#contracts/list/item-search.ts";
import type { FirstRows } from "#contracts/list/question.ts";
import type { AccessTokenSchema } from "#contracts/user/access-token.ts";
import type { AssistantSchema } from "#contracts/user/assistant.ts";

const textsOfToken = onlyNames(
  ({ lastCharacters, name }: typeof AccessTokenSchema.Type) => [
    name,
    lastCharacters,
  ]
);

const textsOfAssistant = onlyNames(
  ({
    label,
    website,
  }: typeof AssistantSchema.Type & { readonly label: string }) => [
    label,
    website,
  ]
);

/**
 * The first `rows` of the `tokens` that fit a search, in the order that they have. The search looks at
 * the name and the last four characters. Tokens with the same name have these characters in their label.
 */
export const tokensPageOf = (
  tokens: readonly (typeof AccessTokenSchema.Type)[],
  question: Pick<FirstRows, "query" | "rows">
) =>
  firstFound(
    distinctNames(tokens, ({ lastCharacters }) => `(…${lastCharacters})`),
    question,
    textsOfToken
  );

/**
 * The first `rows` of the `assistants` that fit a search, in the order that they have. The search looks
 * at the label and the website. Assistants with the same name have a number in their label, which
 * counts all assistants of the user.
 */
export const assistantsPageOf = (
  assistants: readonly (typeof AssistantSchema.Type)[],
  question: Pick<FirstRows, "query" | "rows">
) =>
  firstFound(
    distinctNames(assistants, (_assistant, place) => String(place)),
    question,
    textsOfAssistant
  );
