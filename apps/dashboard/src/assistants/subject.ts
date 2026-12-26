import { AccessTokenIdSchema } from "@louver/contracts/user/access-token";
import { AssistantIdSchema } from "@louver/contracts/user/assistant";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

/** An assistant or a token of the user. `name` is what the list calls it. */
export const Subject = UiSchema.TaggedEnum({
  Assistant: { id: AssistantIdSchema, name: Schema.String },
  Token: { id: AccessTokenIdSchema, name: Schema.String },
});
