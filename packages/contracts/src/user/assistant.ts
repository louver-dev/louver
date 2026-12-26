import * as Schema from "effect/Schema";

import { AccessLimitsSchema } from "./access-limits.ts";

export const AssistantIdSchema = Schema.String.check(
  Schema.isPattern(/^[\da-f]{64}$/u, { expected: "the id of an assistant" })
).pipe(Schema.brand("AssistantId"));

/** An assistant, such as Claude Code, that acts as a user. A user who connects the same assistant on two computers sees it twice. */
export const AssistantSchema = Schema.Struct({
  id: AssistantIdSchema,
  /** The name that the assistant gives itself. Show the website with it, because anybody can choose any name. It has no characters that change the direction of the text around it. */
  name: Schema.String,
  /** The website that describes the assistant, for example `claude.ai`. */
  website: Schema.String,
  connectedAt: Schema.Date,
  /** When the assistant last got a new token. An assistant in use gets one every hour. */
  lastSeenAt: Schema.Date,
  limits: AccessLimitsSchema,
});

export class AssistantNotFound extends Schema.TaggedError<
  AssistantNotFound,
  { readonly brand: unique symbol }
>()("AssistantNotFound", { assistantId: AssistantIdSchema }) {}
