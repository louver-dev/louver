import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { LimitsChange } from "../limits/limits-form.ts";

export const AnswerMessage = UiSchema.TaggedEnum({
  Answered: { href: Schema.String, isAllowed: Schema.Boolean },
  ChangedLimits: { change: LimitsChange },
  Failed: {},
  LostRequest: {},
  LostSession: {},
  PressedAnswer: { isAllowed: Schema.Boolean },
  PressedRetry: {},
});
