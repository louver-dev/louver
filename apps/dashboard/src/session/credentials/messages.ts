import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { AskedSchema } from "./asked-page.ts";
import { FieldSchema, StepSchema } from "./fields.ts";
import { ProblemSchema } from "./problems.ts";

export const CredentialsMessage = UiSchema.TaggedEnum({
  AskedForLink: AskedSchema.fields,
  ChangedCode: { code: Schema.Redacted(Schema.String) },
  ChangedPassword: { password: Schema.Redacted(Schema.String) },
  ChangedText: {
    field: Schema.Literals(["email", "name"]),
    value: Schema.String,
  },
  FailedSubmitCredentials: { problem: ProblemSchema },
  FinishedOpening: {},
  LeftField: { field: FieldSchema },
  LostLink: {},
  RequestedWait: { seconds: Schema.Natural },
  SubmittedForm: {},
  SucceededSubmitCredentials: { href: Schema.Option(Schema.String) },
  TickedCountdown: {},
  ToggledPassword: { isShown: Schema.Boolean },
  ToggledTrust: {},
  WentToStep: { step: StepSchema },
});
