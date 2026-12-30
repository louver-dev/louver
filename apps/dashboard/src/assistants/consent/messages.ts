import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { LimitsChange } from "#dashboard/assistants/limits/limits-form.ts";

export const AnswerMessage = UiSchema.TaggedEnum({
  AnsweredRequest: { isAllowed: Schema.Boolean },
  ChangedLimits: { change: LimitsChange },
  FailedSendAnswer: {},
  LostRequest: {},
  LostSession: {},
  PressedRetry: {},
  SucceededSendAnswer: { href: Schema.String, isAllowed: Schema.Boolean },
});
