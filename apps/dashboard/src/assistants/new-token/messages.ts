import { AccessTokenSecretSchema } from "@louver/contracts/user/access-token";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { LimitsChange } from "../limits/limits-form.ts";
import { LifetimeSchema, LimitSchema } from "./token-form.ts";

export const NewTokenMessage = UiSchema.TaggedEnum({
  ChangedLimits: { change: LimitsChange },
  ChangedName: { name: Schema.String },
  Created: { secret: AccessTokenSecretSchema },
  Failed: {},
  FoundLimit: LimitSchema.fields,
  PickedLifetime: { lifetime: LifetimeSchema },
  Submitted: {},
  Toggled: { isOpen: Schema.Boolean },
});
