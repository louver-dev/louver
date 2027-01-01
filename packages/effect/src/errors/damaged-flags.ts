import * as Schema from "effect/Schema";

import { Problems } from "./problems.ts";

/** The database returned something that Louver cannot read. `problems` says what is wrong, and where. */
export class DamagedFlags extends Schema.TaggedError<
  DamagedFlags,
  { readonly brand: unique symbol }
>()("DamagedFlags", { message: Schema.String, problems: Problems }) {}
