import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { FieldSchema, StepSchema } from "./fields.ts";
import { ProblemSchema } from "./problems.ts";

export const CredentialsMessage = UiSchema.TaggedEnum({
  ChangedCode: { code: Schema.Redacted(Schema.String) },
  ChangedPassword: { password: Schema.Redacted(Schema.String) },
  ChangedText: {
    field: Schema.Literals(["email", "name"]),
    value: Schema.String,
  },
  Failed: { problem: ProblemSchema },
  LeftField: { field: FieldSchema },
  LostLink: {},
  Opened: {},
  RequestedWait: { seconds: Schema.Natural },
  Submitted: {},
  Succeeded: { href: Schema.Option(Schema.String) },
  ToggledPassword: { isShown: Schema.Boolean },
  ToggledTrust: {},
  Waited: {},
  WentTo: { step: StepSchema },
});
