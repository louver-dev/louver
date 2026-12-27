import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { SecretSchema } from "../../domain/session/secret.ts";
import { ProblemSchema } from "./form.ts";

/** Why the user opened the dialog. */
export const GoalSchema = Schema.Literals(["renew", "turnOff", "turnOn"]);

export const TwoFactorMessage = UiSchema.TaggedEnum({
  ChangedCode: { code: Schema.Redacted(Schema.String) },
  ChangedPassword: { password: Schema.Redacted(Schema.String) },
  Closed: {},
  GotCodes: { backupCodes: SecretSchema },
  Opened: { goal: GoalSchema },
  Refused: { problem: ProblemSchema },
  Started: { address: SecretSchema, backupCodes: SecretSchema },
  Submitted: {},
  ToggledPassword: { isShown: Schema.Boolean },
  TurnedOff: {},
  Unanswered: {},
});
