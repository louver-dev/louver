import * as Schema from "effect/Schema";

import { Problems } from "./problems.ts";

/** The change does not fit, for example because a rule uses a segment that does not exist. Louver saved nothing. `problems` contains no keys of users and no values of their attributes. */
export class InvalidChange extends Schema.TaggedError<
  InvalidChange,
  { readonly brand: unique symbol }
>()("InvalidChange", { message: Schema.String, problems: Problems }) {}
