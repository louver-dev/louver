import * as Schema from "effect/Schema";

import { AccessTokenSchema } from "#contracts/user/access-token.ts";
import { AssistantSchema } from "#contracts/user/assistant.ts";

import { ReachSchema } from "./reach.ts";

const reach = Schema.optionalKey(ReachSchema);

/** An access token in the list of its user. It has a `reach` if it is only for chosen projects. */
export const TokenRowSchema = Schema.Struct({
  ...AccessTokenSchema.fields,
  reach,
});

/** An assistant in the list of its user. It has a `reach` if it is only for chosen projects. */
export const AssistantRowSchema = Schema.Struct({
  ...AssistantSchema.fields,
  reach,
});
