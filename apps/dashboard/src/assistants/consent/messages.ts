import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

export const AnswerMessage = UiSchema.TaggedEnum({
  Answered: { href: Schema.String, isAllowed: Schema.Boolean },
  Failed: {},
  LostRequest: {},
  LostSession: {},
  PressedAnswer: { isAllowed: Schema.Boolean },
  PressedRetry: {},
});
