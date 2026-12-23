import * as Schema from "effect/Schema";

/** The code that Louver logs until the installation has an owner. */
export const SetupCodeSchema = Schema.Redacted(Schema.String);

/** The log of the server shows the correct code. */
export class WrongSetupCode extends Schema.TaggedError<
  WrongSetupCode,
  { readonly brand: unique symbol }
>()("WrongSetupCode", {}) {}

/** The installation already has an owner. New users need an invitation from an owner. */
export class AlreadySetUp extends Schema.TaggedError<
  AlreadySetUp,
  { readonly brand: unique symbol }
>()("AlreadySetUp", {}) {}
