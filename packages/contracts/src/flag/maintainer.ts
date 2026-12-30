import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { UserIdSchema } from "#contracts/user/user.ts";

/** The user who looks after a flag, or `null` if nobody does. */
export const MaintainerIdSchema = Schema.NullOr(UserIdSchema);

/** The `maintainerId` of a flag that nobody looks after. */
export const nobody = Option.getOrNull(Option.none());
