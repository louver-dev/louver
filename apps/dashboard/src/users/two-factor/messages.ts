import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { SecretSchema } from "#dashboard/domain/session/secret.ts";

import { ProblemSchema } from "./form.ts";

/** Why the user opened the dialog. */
export const GoalSchema = Schema.Literals(["renew", "turnOff", "turnOn"]);

export const TwoFactorMessage = UiSchema.TaggedEnum({
  ChangedCode: { code: Schema.Redacted(Schema.String) },
  ChangedPassword: { password: Schema.Redacted(Schema.String) },
  Closed: {},
  FailedChangeTwoFactor: { problem: ProblemSchema },
  GotBackupCodes: { backupCodes: SecretSchema },
  LostAnswer: {},
  Opened: { goal: GoalSchema },
  StartedSetup: { address: SecretSchema, backupCodes: SecretSchema },
  SubmittedForm: {},
  SucceededChangeTwoFactor: {},
  ToggledPassword: { isShown: Schema.Boolean },
});
