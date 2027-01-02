import {
  AccessTokenSchema,
  AccessTokenSecretSchema,
} from "@louver/contracts/user/access-token";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { LimitsChange } from "#dashboard/assistants/limits/limits-form.ts";

import { LifetimeSchema, LimitSchema } from "./token-form.ts";

export const NewTokenMessage = UiSchema.TaggedEnum({
  ChangedLimits: { change: LimitsChange },
  ChangedName: { name: Schema.String },
  FailedSendNewToken: {},
  FoundLimit: LimitSchema.fields,
  PickedLifetime: { lifetime: LifetimeSchema },
  PressedRetry: {},
  SubmittedForm: {},
  SucceededSendNewToken: {
    secret: AccessTokenSecretSchema,
    token: AccessTokenSchema,
  },
  Toggled: { isOpen: Schema.Boolean },
});

export const NewTokenEvent = UiSchema.TaggedEnum({
  CreatedToken: { token: AccessTokenSchema },
});
